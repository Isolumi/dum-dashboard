"""Exercise the controller with every external call replaced. Never invoke SSH."""
import json
import os
import unittest
import tempfile
import threading
from pathlib import Path
from unittest.mock import patch

with patch.dict(os.environ, PC="fixture", PI="relay"):
    import bridge
    import sample


class PowerTests(unittest.TestCase):
    def setUp(self):
        tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.path = Path(tmp)/"pc.db"
        self.history = bridge.History(self.path)
        self.controller = bridge.Controller(self.history)
        self.now = bridge.now_ms()
        self.row = dict(time=self.now, allowed=True, cpu=13, ram=10, total=60, temp=50, gpu=4,
                        gpuTemp=43, vram=3, capacity=32, watts=55, busy=False)
        self.history.save([self.row], self.now)
        self.addCleanup(self.history.writer.close)
        self.pc = self.enterContext(patch.object(bridge, "desktop"))
        self.relay = self.enterContext(patch.object(bridge, "relay"))
        self.online = self.enterContext(patch.object(bridge, "online", return_value=True))
        self.pc.return_value = json.dumps({"busy": False, "allowed": True})

    def read(self):
        return self.controller.handle({"action": "status"})

    def test_read_only_and_permission(self):
        self.history.save([dict(self.row, time=self.now+1000, allowed=False)], self.now)
        self.assertIsNone(self.read()["ticket"])
        self.assertEqual(self.read()["state"], "online")
        self.pc.assert_not_called()
        self.relay.assert_not_called()

    def test_wake_once(self):
        self.history.recent.clear()
        self.online.return_value = False
        wake = {"action": "wake", "ticket": self.read()["ticket"]}
        self.assertEqual(self.controller.handle(wake)["result"], "starting")
        self.assertEqual(self.controller.handle(wake)["result"], "expired")
        self.assertEqual(self.read()["state"], "starting")
        self.relay.assert_called_once_with("wake")
        self.pc.assert_not_called()

    def test_changed_state(self):
        ticket = self.read()["ticket"]
        self.online.return_value = False
        self.assertEqual(self.controller.handle({"action":"shutdown","ticket":ticket})["result"],"expired")
        self.pc.assert_not_called()

    def test_busy_requires_ack_and_single_use(self):
        ticket = self.read()["ticket"]
        self.pc.return_value = '{"busy":true,"allowed":true}'
        self.assertEqual(self.controller.handle({"action":"shutdown","ticket":ticket})["result"],"busy")
        self.assertTrue(all(c.args[0]=="python3 -" for c in self.pc.call_args_list))
        shutdown = {"action":"shutdown","ticket":self.read()["ticket"],"ack":True}
        self.assertEqual(self.controller.handle(shutdown)["result"], "stopping")
        self.pc.assert_called_with("sudo -n /usr/bin/systemctl poweroff")
        self.assertEqual(self.controller.handle(shutdown)["result"], "expired")
        self.assertEqual(self.read()["state"], "stopping")


    def test_replay_and_capture_time(self):
        self.history.save([self.row, dict(self.row, time=self.now+2000)], self.now+10000)
        restored = bridge.History(self.path)
        self.assertEqual([r["time"] for r in restored.read()], [self.now, self.now+2000])
        self.assertIs(restored.read()[0]["busy"], False)
        self.assertNotIn("allowed", self.read()["samples"][0])
        self.assertEqual(self.read()["samples"][0]["time"], self.now)
        self.pc.assert_not_called()

    def test_stale_capture_and_invalid_payloads(self):
        with patch.object(bridge, "now_ms", return_value=self.now+20000):
            self.assertEqual(self.read()["state"], "unknown")
            self.assertIsNone(self.read()["ticket"])
        for extra in [dict(gpu=101), dict(cpu=float("nan")), dict(allowed="yes"), dict(action="shutdown")]:
            with self.assertRaises(ValueError):
                self.history.save([dict(self.row, **extra)], self.now)
        self.history.save([dict(self.row, time=self.now+60000)], self.now)
        self.assertEqual(len(self.history.read()), 1)
        self.pc.assert_not_called()

    def test_history(self):
        self.history.save([dict(self.row, time=self.now+2000, cpu=17, gpu=None)], self.now+2000)
        with patch("metrics.now_ms", return_value=self.now+5000):
            result = self.history.history(60)
            self.assertEqual(result["points"], [(self.now, self.now+2000, 2, 15, 4, 16.7)])
        self.assertRaises(KeyError, self.history.history, 500000)

    def test_retention_and_recovery(self):
        later = self.now + 8*86400000
        self.history.save([dict(self.row, time=later)], later)
        with patch("metrics.now_ms", return_value=later):
            self.assertEqual(len(bridge.History(self.path).read()), 1)
            self.assertEqual(self.history.history(10080)["points"][0][:2], (later, later))
        self.pc.assert_not_called()

    def test_permission_rechecked(self):
        ticket = self.read()["ticket"]
        self.pc.return_value = '{"busy":false,"allowed":false}'
        self.assertEqual(self.controller.handle({"action":"shutdown","ticket":ticket})["result"],"denied")
        self.pc.assert_called_once_with("python3 -", bridge.SAMPLE)



class NvidiaTests(unittest.TestCase):
    def setUp(self):
        self.lib = self.enterContext(patch.object(sample.ct, "CDLL")).return_value
        self.lib.nvmlInit_v2.return_value = 0
        self.lib.nvmlDeviceGetHandleByIndex_v2.return_value = 0
        self.gpu = sample.Nvidia()
        self.addCleanup(self.gpu.close)

        def write(**values):
            def query(_handle, *args):
                for field, value in values.items():
                    setattr(args[-1]._obj, field, value)
                return 0
            return query

        self.lib.nvmlDeviceGetUtilizationRates.side_effect = write(gpu=12)
        self.lib.nvmlDeviceGetMemoryInfo_v2.side_effect = write(total=32 << 30, used=9 << 30)
        self.lib.nvmlDeviceGetPowerUsage.side_effect = write(value=81324)
        self.lib.nvmlDeviceGetFieldValues.side_effect = write(result=0, kind=0, value=47.25)
        self.lib.nvmlDeviceGetComputeRunningProcesses_v3.return_value = 0

    def test_units_and_reuse(self):
        with patch.object(sample.subprocess, "check_output") as cli:
            for _ in range(3):
                self.assertEqual(self.gpu.read(), dict(gpu=12, busy=False, watts=81,
                                                       capacity=32, vram=9, gpuTemp=47.25))
            self.lib.nvmlInit_v2.assert_called_once()
            self.lib.nvmlDeviceGetHandleByIndex_v2.assert_called_once()
            cli.assert_not_called()

    def test_active_compute_job_at_low_utilization(self):
        def count(_device, size, buffer):
            self.assertIsNone(buffer)
            size._obj.value = 1
            return 7
        self.lib.nvmlDeviceGetComputeRunningProcesses_v3.side_effect = count
        self.assertIs(self.gpu.read()["busy"], True)
        self.assertIs(sample.gpu_busy(50, 0), True)
        self.assertIs(sample.gpu_busy(49, 0), False)

    def test_partial_failure_never_reports_idle(self):
        self.lib.nvmlDeviceGetComputeRunningProcesses_v3.return_value = 4
        self.lib.nvmlDeviceGetFieldValues.side_effect = None
        self.lib.nvmlDeviceGetFieldValues.return_value = 3
        self.lib.nvmlDeviceGetTemperature.return_value = 3
        data = self.gpu.read()
        self.assertIsNone(data["busy"])
        self.assertNotIn("gpuTemp", data)
        self.assertEqual(data["gpu"], 12)
        self.assertIsNone(sample.gpu_busy(None, 0))

    def test_driver_loss_reconnect_and_no_stale_sample(self):
        self.lib.nvmlDeviceGetUtilizationRates.side_effect = [15, 3]
        self.assertEqual(self.gpu.read(), {})
        self.lib.nvmlShutdown.assert_called_once()
        self.assertIsNone(self.gpu.read()["busy"])
        self.assertEqual(self.lib.nvmlInit_v2.call_count, 2)

    def test_missing_library(self):
        sample.ct.CDLL.side_effect = OSError()
        self.assertEqual(self.gpu.read(), {})

    def test_stalled_preflight_keeps_permission_but_never_claims_idle(self):
        release = threading.Event()
        self.addCleanup(release.set)
        self.lib.nvmlInit_v2.side_effect = lambda: int(release.wait(5))
        with patch.object(sample, "cpu", return_value=(200, 10)), \
                patch.object(sample, "temperature", return_value=47), \
                patch.object(sample.Path, "read_text", return_value="MemTotal: 2048 kB\nMemAvailable: 1024 kB"):
            worker = sample.GpuWorker(once=True)
            try:
                row, _ = sample.collect((100, 5), True, worker)
                self.assertFalse(worker.done.is_set())
                self.assertIs(row["allowed"], True)
                self.assertIsNone(row["busy"])
                self.assertIsNone(row["gpu"])
            finally:
                release.set()
                self.assertTrue(worker.done.wait(2))

    def test_timeout_does_not_reuse_data_or_start_more_threads(self):
        with patch.object(sample.threading, "Thread") as thread:
            worker = sample.GpuWorker()
            worker.result = {"busy": False}
            with patch.object(worker.done, "wait", return_value=False):
                self.assertEqual(worker.read(), {})
                self.assertEqual(worker.read(), {})
            thread.assert_called_once()


if __name__ == "__main__":
    unittest.main()
