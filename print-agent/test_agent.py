import unittest
from unittest.mock import patch, MagicMock
from agent import render, send
class AgentTests(unittest.TestCase):
    def test_render(self):
        data=render({"text":"TEST\x1b@\n2 x Taco","cut":False})
        self.assertEqual(data,b"\x1b@TEST @\n2 x Taco\n\n\n")
        self.assertTrue(render({"text":"TEST","cut":True}).endswith(b"\x1dV\x00"))
    @patch("agent.socket.create_connection")
    def test_tcp_private(self,connect):
        conn=MagicMock()
        connect.return_value.__enter__.return_value=conn
        send({"type":"tcp","host":"192.168.1.50","port":9100},b"TEST")
        connect.assert_called_once_with(("192.168.1.50",9100),timeout=8)
        conn.sendall.assert_called_once_with(b"TEST")
        with self.assertRaises(ValueError):
            send({"type":"tcp","host":"8.8.8.8"},b"TEST")
if __name__=="__main__":
    unittest.main()
