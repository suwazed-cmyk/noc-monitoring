"""Klien SNMP v2c minimal (BER encoder/decoder murni Python) — GET, GETNEXT, GETBULK, WALK."""
import logging
import random
import socket
import time

log = logging.getLogger("nocmon.snmp")


class SnmpError(Exception):
    pass


class SnmpTimeout(SnmpError):
    pass


END_TYPES = (0x80, 0x81, 0x82)  # noSuchObject, noSuchInstance, endOfMibView
ERR_NAMES = {1: "tooBig", 2: "noSuchName", 3: "badValue", 4: "readOnly", 5: "genErr", 6: "noAccess"}


def ber_len(n):
    if n < 0x80:
        return bytes([n])
    b = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(b)]) + b


def tlv(tag, val):
    return bytes([tag]) + ber_len(len(val)) + val


def ber_int(v):
    n = max(1, (v.bit_length() + 8) // 8)
    return tlv(0x02, v.to_bytes(n, "big", signed=True))


def ber_oid(oid):
    p = [int(x) for x in oid.strip(".").split(".")]
    out = bytearray([p[0] * 40 + p[1]])
    for v in p[2:]:
        chunk = [v & 0x7F]
        v >>= 7
        while v:
            chunk.insert(0, 0x80 | (v & 0x7F))
            v >>= 7
        out += bytes(chunk)
    return tlv(0x06, bytes(out))


def read_len(buf, pos):
    b = buf[pos]
    pos += 1
    if b & 0x80 == 0:
        return b, pos
    n = b & 0x7F
    v = 0
    for _ in range(n):
        v = (v << 8) | buf[pos]
        pos += 1
    return v, pos


def read_tlv(buf, pos):
    tag = buf[pos]
    pos += 1
    ln, pos = read_len(buf, pos)
    if pos + ln > len(buf):
        raise SnmpError("paket terpotong")
    return tag, buf[pos:pos + ln], pos + ln


def oid_str(b):
    if not b:
        return ""
    parts = [b[0] // 40, b[0] % 40]
    v = 0
    for x in b[1:]:
        v = (v << 7) | (x & 0x7F)
        if x & 0x80 == 0:
            parts.append(v)
            v = 0
    return ".".join(str(x) for x in parts)


def decode_value(tag, raw):
    if tag in END_TYPES or tag == 0x05:
        return None
    if tag == 0x02:
        return int.from_bytes(raw, "big", signed=True) if raw else 0
    if tag in (0x41, 0x42, 0x43, 0x46, 0x47):
        return int.from_bytes(raw, "big") if raw else 0
    if tag == 0x40 and len(raw) == 4:
        return ".".join(str(x) for x in raw)
    if tag == 0x06:
        return oid_str(raw)
    if tag == 0x04:
        try:
            return raw.decode("utf-8")
        except UnicodeDecodeError:
            return raw.decode("latin-1")
    return raw.hex()


def _oid_key(oid):
    return tuple(int(x) for x in oid.split(".") if x)


DEFAULT_MAX_REP = 8  # GETBULK kecil: respons ≤ MTU tunnel (WireGuard ±1420) sehingga tidak terfragmentasi


class Snmp:
    def __init__(self, host, community, port=161, timeout=4.0, retries=3, max_rep=DEFAULT_MAX_REP):
        self.host = host
        self.max_rep = max(1, min(24, int(max_rep or DEFAULT_MAX_REP)))
        self.port = int(port)
        self.com = community.encode()
        self.timeout = float(timeout)
        self.retries = int(retries)
        self.bulk_ok = True
        self.requests = 0
        self.walk_adapt = 0
        self._addr = None
        self._sock = None

    def _resolve(self):
        if self._addr is None:
            info = socket.getaddrinfo(self.host, self.port, 0, socket.SOCK_DGRAM)
            # utamakan IPv4
            info.sort(key=lambda x: 0 if x[0] == socket.AF_INET else 1)
            self._family, self._addr = info[0][0], info[0][4]
        return self._addr

    def close(self):
        if self._sock is not None:
            try:
                self._sock.close()
            except Exception:
                pass
            self._sock = None

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()

    def _socket(self):
        if self._sock is None:
            self._resolve()
            self._sock = socket.socket(self._family, socket.SOCK_DGRAM)
        return self._sock

    def request(self, pdu_tag, oids, non_rep=0, max_rep=0):
        """Kirim PDU, kembalikan list (oid, value, tag)."""
        reqid = random.randint(1, 0x7FFFFFFF)
        vbl = b"".join(tlv(0x30, ber_oid(o) + tlv(0x05, b"")) for o in oids)
        pdu = tlv(pdu_tag, ber_int(reqid) + ber_int(non_rep) + ber_int(max_rep) + tlv(0x30, vbl))
        pkt = tlv(0x30, ber_int(1) + tlv(0x04, self.com) + pdu)
        s = self._socket()
        addr = self._addr
        for _attempt in range(self.retries + 1):
            self.requests += 1
            s.sendto(pkt, addr)
            deadline = time.time() + self.timeout
            while True:
                left = deadline - time.time()
                if left <= 0:
                    break
                s.settimeout(left)
                try:
                    data, _src = s.recvfrom(65535)
                except socket.timeout:
                    break
                except OSError as e:
                    raise SnmpError("socket: %s" % e)
                try:
                    rid, res = self._parse(data)
                except SnmpError:
                    continue
                if rid != reqid:
                    continue  # balasan telat dari request sebelumnya
                return res
        raise SnmpTimeout("timeout (%s:%d)" % (self.host, self.port))

    def _parse(self, data):
        try:
            _, body, _ = read_tlv(data, 0)
            pos = 0
            _, _, pos = read_tlv(body, pos)  # versi
            _, _, pos = read_tlv(body, pos)  # community
            tag, pdu, _ = read_tlv(body, pos)
            if tag != 0xA2:
                raise SnmpError("PDU tak dikenal 0x%x" % tag)
            q = 0
            _, ridb, q = read_tlv(pdu, q)
            rid = int.from_bytes(ridb, "big", signed=True)
            _, err, q = read_tlv(pdu, q)
            _, _eidx, q = read_tlv(pdu, q)
            errv = int.from_bytes(err, "big") if err else 0
            _, vbl, _ = read_tlv(pdu, q)
        except (IndexError, ValueError) as e:
            raise SnmpError("paket rusak: %s" % e)
        if errv:
            return rid, SnmpError("SNMP error %s" % ERR_NAMES.get(errv, errv))
        out = []
        r = 0
        while r < len(vbl):
            _, vb, r = read_tlv(vbl, r)
            s2 = 0
            _, ob, s2 = read_tlv(vb, s2)
            vt, vbts, s2 = read_tlv(vb, s2)
            out.append((oid_str(ob), decode_value(vt, vbts), vt))
        return rid, out

    def _req(self, *a, **kw):
        res = self.request(*a, **kw)
        if isinstance(res, SnmpError):
            raise res
        return res

    def get(self, oid):
        r = self._req(0xA0, [oid])
        return r[0][1] if r else None

    def get_many(self, oids):
        """GET banyak OID dalam satu paket. OID yang tidak ada → None."""
        res = {}
        for i in range(0, len(oids), 20):
            chunk = oids[i:i + 20]
            try:
                r = self._req(0xA0, chunk)
                for oid, val, _t in r:
                    res[oid] = val
            except SnmpTimeout:
                raise
            except SnmpError:
                # agent v1-style menolak seluruh PDU bila 1 OID tidak ada → ambil satu per satu
                for o in chunk:
                    try:
                        res[o] = self.get(o)
                    except SnmpTimeout:
                        raise
                    except SnmpError:
                        res[o] = None
        return {o: res.get(o) for o in oids}

    def walk(self, base, max_rep=None, limit=20000):
        """Walk subtree dengan GETBULK (fallback GETNEXT). Bila satu permintaan bulk timeout, diulang
        sekali dengan max-repetitions separuhnya (respons lebih kecil, lebih tahan jalur lossy/MTU kecil)
        sebelum timeout diteruskan; hasil yang sudah terkumpul dipertahankan."""
        max_rep = max(1, min(24, int(max_rep or self.max_rep)))
        adapted = False
        base = base.strip(".")
        prefix = base + "."
        res = {}
        cur = base
        last_key = _oid_key(base)
        while len(res) < limit:
            if self.bulk_ok:
                try:
                    vbs = self._req(0xA5, [cur], 0, max_rep)
                except SnmpTimeout:
                    if adapted or max_rep <= 1:
                        raise
                    adapted = True
                    log.debug("walk %s:%d %s timeout di max_rep=%d, diulang dengan %d",
                              self.host, self.port, base, max_rep, max(1, max_rep // 2))
                    max_rep = max(1, max_rep // 2)
                    self.walk_adapt += 1
                    continue
                except SnmpError:
                    self.bulk_ok = False
                    continue
            else:
                vbs = self._req(0xA1, [cur])
            if not vbs:
                break
            done = False
            for oid, val, typ in vbs:
                if typ in END_TYPES or not oid.startswith(prefix):
                    done = True
                    break
                k = _oid_key(oid)
                if k <= last_key:  # agent tidak naik urut → hentikan agar tidak loop
                    done = True
                    break
                last_key = k
                res[oid[len(prefix):]] = val
                cur = oid
            if done:
                break
        return res
