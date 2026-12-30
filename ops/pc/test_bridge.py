"""Exercise the controller with every external call replaced. Never invoke SSH."""
import json
import os
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch

with patch.dict(os.environ, PC="fixture", PI="relay"):
    import bridge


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


if __name__ == "__main__":
    unittest.main()
