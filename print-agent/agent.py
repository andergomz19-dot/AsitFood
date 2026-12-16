"""ASIT FOOD local ESC/POS agent. Python 3.10+. No inbound server."""
import argparse
import ipaddress
import json
import socket
import time
import urllib.request
from urllib.parse import urlparse

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def request(base, token, payload):
    req = urllib.request.Request(base.rstrip("/") + "/api/print-agent",
        data=json.dumps(payload).encode("utf-8"), method="POST",
        headers={"Authorization":"Bearer "+token,"Content-Type":"application/json"})
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=15) as response:
        return json.load(response)

def render(job):
    # ASCII only; strip injected printer control bytes. Optional compatible cutter.
    text = "".join(c if c == "\n" or 32 <= ord(c) <= 126 else " " for c in job["text"])
    return b"\x1b@" + text.encode("ascii") + b"\n\n\n" + (b"\x1dV\x00" if job["cut"] else b"")

def send(target, data):
    if target["type"] == "tcp":
        ip = ipaddress.ip_address(target["host"])
        if ip.version != 4 or not any(ip in ipaddress.ip_network(net) for net in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")):
            raise ValueError("Use una IP privada IPv4 del restaurante")
        with socket.create_connection((str(ip), int(target.get("port",9100))), timeout=8) as printer:
            printer.sendall(data)
    elif target["type"] == "windows":
        import win32print
        h = win32print.OpenPrinter(target["name"])
        try:
            win32print.StartDocPrinter(h,1,("ASIT FOOD",None,"RAW"))
            try:
                win32print.StartPagePrinter(h)
                try:
                    if win32print.WritePrinter(h,data) != len(data):
                        raise IOError("Escritura incompleta")
                finally:
                    win32print.EndPagePrinter(h)
            finally:
                win32print.EndDocPrinter(h)
        finally:
            win32print.ClosePrinter(h)
    else:
        raise ValueError("Tipo de impresora no compatible")

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--config",required=True)
    args=parser.parse_args()
    with open(args.config,encoding="utf-8") as handle:
        config=json.load(handle)
    base=config["base_url"]
    u=urlparse(base)
    if u.scheme!="https" or not u.hostname or u.username or u.password or u.query or u.fragment or u.path not in ("","/"):
        raise ValueError("Configura el origen HTTPS de ASIT FOOD")
    stations=config["stations"]
    if not 1 <= len(stations) <= 2 or len({s["token"] for s in stations}) != len(stations):
        raise ValueError("Configura una o dos estaciones con claves distintas")
    print("ASIT Print Agent iniciado. Ctrl+C para detener.",flush=True)
    while True:
        for station in stations:
            try:
                job=request(base,station["token"],{"action":"claim"}).get("job")
                if not job:
                    continue
                ok=False
                try:
                    send(station["target"],render(job))
                    ok=True
                except Exception:
                    print("Fallo de envio; revisar impresora antes de reimprimir.",flush=True)
                # Never resend automatically after an uncertain write/ack.
                request(base,station["token"],{"action":"ack","id":job["id"],"claimId":job["claimId"],"ok":ok})
                print("Trabajo enviado" if ok else "Trabajo pendiente de revision",flush=True)
            except Exception:
                print("No se pudo consultar o confirmar la cola; revisar conexion.",flush=True)
        time.sleep(3)

if __name__=="__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
