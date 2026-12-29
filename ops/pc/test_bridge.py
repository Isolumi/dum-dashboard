"""Exercise the controller with every external call replaced. Never invoke SSH."""
import json
import os
import unittest
from unittest.mock import patch

with patch.dict(os.environ, PC="fixture", PI="relay"):
    import bridge


class PowerTests(unittest.TestCase):
    def setUp(self):
        self.controller = bridge.Controller()
        self.pc = self.enterContext(patch.object(bridge, "desktop"))
        self.relay = self.enterContext(patch.object(bridge, "relay"))
        self.online = self.enterContext(patch.object(bridge, "online", return_value=True))
        self.pc.return_value = json.dumps({"busy": False, "allowed": True})

    def read(self):
        return self.controller.handle({"action": "status"})

    def test_read_only_and_permission(self):
        self.pc.return_value = '{"busy":null,"allowed":false}'
        self.assertIsNone(self.read()["ticket"])
        self.assertEqual(self.read()["state"], "online")
        self.pc.assert_called_once_with("python3 -", bridge.SAMPLE)
        self.relay.assert_not_called()

    def test_wake_once(self):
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
        self.pc.assert_called_once_with("python3 -", bridge.SAMPLE)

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


if __name__ == "__main__":
    unittest.main()
