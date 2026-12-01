"""Kueri grafik: pemilihan tier otomatis (raw/1m/5m/1h), ekor data dari raw, statistik peak/avg/95th percentile."""
import math
import time

NICE_STEPS = (2, 5, 10, 15, 20, 30, 60, 120, 180, 300, 600, 900, 1200, 1800, 3600, 7200, 10800, 21600,
              43200, 86400, 172800, 604800)
MAX_POINTS = 900


def pick_step(span, res):
    want = span / float(MAX_POINTS)
    for s in NICE_STEPS:
        if s >= res and s >= want:
            return s
    return NICE_STEPS[-1]


def pick_tier(cfg, start, end, now):
    ret = cfg["retention"]
    poll = max(2, int(cfg["poll_interval"]))
    span = max(60, end - start)
    tiers = (
        ("raw", poll, ret["raw_hours"] * 3600),
        ("if_m1", 60, ret["m1_days"] * 86400),
        ("if_m5", 300, ret["m5_days"] * 86400),
        ("if_h1", 3600, ret["h1_days"] * 86400),
    )
    for name, res, keep in tiers:
        if start >= now - keep - 120 and span / float(res) <= 4500:
            return name, res
    return "if_h1", 3600


def percentile(vals, p):
    vals = sorted(v for v in vals if v is not None)
    if not vals:
        return None
    k = max(0, int(math.ceil(p / 100.0 * len(vals))) - 1)
    return vals[k]


def _bexpr(step, off):
    # bucket sejajar zona waktu lokal (penting untuk bucket ≥ 1 jam)
    return "(((ts+%d)/%d)*%d-%d)" % (off, step, step, off)


def traffic(db, cfg, rid, idxs, start, end, now=None):
    now = int(now or time.time())
    start, end = int(start), int(end)
    idxs = [str(i) for i in idxs if str(i).isdigit()][:32]
    tier, res = pick_tier(cfg, start, end, now)
    step = pick_step(end - start, res)
    off = int(cfg["tz_offset_min"]) * 60
    out = {"tier": tier, "step": step, "start": start, "end": end, "points": [], "stats": {}}
    if not idxs:
        return out
    ph = ",".join("?" * len(idxs))
    b = _bexpr(step, off)
    rows = []
    raw_from = start
    if tier != "raw":
        wm = db.meta_get("wm_" + tier)
        wm = int(wm) if wm is not None else start
        hi = min(end, wm)
        if hi > start:
            rows += db.q("""SELECT %s b, idx, SUM(ain*n)/NULLIF(SUM(n),0), SUM(aout*n)/NULLIF(SUM(n),0),
                    MAX(xin), MAX(xout), SUM(bin), SUM(bout), SUM(n)
                FROM %s WHERE rid=? AND idx IN (%s) AND ts>=? AND ts<? GROUP BY b, idx""" % (b, tier, ph),
                         [rid] + idxs + [start, hi])
        raw_from = max(start, wm)
    if end > raw_from:
        rows += db.q("""SELECT %s b, idx, AVG(rin), AVG(rout), MAX(rin), MAX(rout), SUM(bin), SUM(bout), COUNT(rin)
            FROM if_raw WHERE rid=? AND idx IN (%s) AND ts>=? AND ts<? GROUP BY b, idx""" % (b, ph),
                     [rid] + idxs + [raw_from, end])
    # gabung (b, idx) yang muncul di dua sumber, lalu jumlahkan antar interface
    per = {}
    for bb, idx, ai, ao, xi, xo, bi, bo, n in rows:
        key = (int(bb), idx)
        n = n or 0
        cur = per.get(key)
        if cur is None:
            per[key] = [ai, ao, xi, xo, bi or 0, bo or 0, n]
        else:
            tot = cur[6] + n
            if tot:
                cur[0] = ((cur[0] or 0) * cur[6] + (ai or 0) * n) / tot if (cur[0] is not None or ai is not None) else None
                cur[1] = ((cur[1] or 0) * cur[6] + (ao or 0) * n) / tot if (cur[1] is not None or ao is not None) else None
            cur[2] = max(x for x in (cur[2], xi) if x is not None) if (cur[2] is not None or xi is not None) else None
            cur[3] = max(x for x in (cur[3], xo) if x is not None) if (cur[3] is not None or xo is not None) else None
            cur[4] += bi or 0
            cur[5] += bo or 0
            cur[6] = tot
    agg = {}
    for (bb, _idx), v in per.items():
        a = agg.setdefault(bb, [None, None, None, None, 0, 0])
        for i in range(4):
            if v[i] is not None:
                a[i] = (a[i] or 0) + v[i]
        a[4] += v[4]
        a[5] += v[5]
    pts = []
    for bb in sorted(agg):
        a = agg[bb]
        pts.append([bb] + [round(x, 1) if x is not None else None for x in a[:4]])
    out["points"] = pts
    ins = [p[1] for p in pts if p[1] is not None]
    outs = [p[2] for p in pts if p[2] is not None]
    out["stats"] = {
        "avg_in": sum(ins) / len(ins) if ins else None,
        "avg_out": sum(outs) / len(outs) if outs else None,
        "peak_in": max([p[3] for p in pts if p[3] is not None] or [None] if pts else [None]),
        "peak_out": max([p[4] for p in pts if p[4] is not None] or [None] if pts else [None]),
        "p95_in": percentile(ins, 95),
        "p95_out": percentile(outs, 95),
        "bytes_in": sum(agg[k][4] for k in agg),
        "bytes_out": sum(agg[k][5] for k in agg),
    }
    st = out["stats"]
    st["p95"] = max(x for x in (st["p95_in"], st["p95_out"], 0) if x is not None)
    return out


def system(db, cfg, rid, start, end, now=None):
    now = int(now or time.time())
    start, end = int(start), int(end)
    raw_keep = cfg["retention"]["raw_hours"] * 3600
    span = max(60, end - start)
    use_raw = start >= now - raw_keep - 120 and span <= 6 * 3600
    res = max(2, int(cfg["poll_interval"])) if use_raw else 300
    step = pick_step(span, res)
    off = int(cfg["tz_offset_min"]) * 60
    b = _bexpr(step, off)
    rows = []
    raw_from = start
    if not use_raw:
        wm = db.meta_get("wm_sys_m5")
        wm = int(wm) if wm is not None else start
        hi = min(end, wm)
        if hi > start:
            rows += db.q("""SELECT %s b, AVG(cpu), MAX(cpu_max), AVG(mem), AVG(temp), MAX(pppoe), MAX(hotspot), AVG(avail),
                    AVG(volt), AVG(disk)
                FROM sys_m5 WHERE rid=? AND ts>=? AND ts<? GROUP BY b""" % b, (rid, start, hi))
        raw_from = max(start, wm)
    if end > raw_from:
        rows += db.q("""SELECT %s b, AVG(cpu), MAX(cpu), AVG(100.0*mem_used/NULLIF(mem_total,0)), AVG(temp),
                MAX(pppoe), MAX(hotspot), 100.0*SUM(ok)/COUNT(*), AVG(volt), AVG(100.0*disk_used/NULLIF(disk_total,0))
            FROM sys_raw WHERE rid=? AND ts>=? AND ts<? GROUP BY b""" % b, (rid, raw_from, end))
    m = {}
    for r in rows:
        m[int(r[0])] = [round(x, 2) if isinstance(x, float) else x for x in r[1:]]
    pts = [[k] + m[k] for k in sorted(m)]
    avail = [p[7] for p in pts if p[7] is not None]
    return {"step": step, "start": start, "end": end, "points": pts,
            "fields": ["ts", "cpu", "cpu_max", "mem", "temp", "pppoe", "hotspot", "avail", "volt", "disk"],
            "stats": {"avail": sum(avail) / len(avail) if avail else None,
                      "cpu_peak": max([p[2] for p in pts if p[2] is not None] or [None]),
                      "cpu_avg": (lambda v: sum(v) / len(v) if v else None)([p[1] for p in pts if p[1] is not None])}}


def ping(db, cfg, target, start, end, now=None):
    now = int(now or time.time())
    start, end = int(start), int(end)
    raw_keep = cfg["retention"]["raw_hours"] * 3600
    span = max(60, end - start)
    use_raw = start >= now - raw_keep - 120 and span <= 6 * 3600
    res = cfg["ping"]["interval"] if use_raw else 300
    step = pick_step(span, res)
    off = int(cfg["tz_offset_min"]) * 60
    b = _bexpr(step, off)
    rows = []
    raw_from = start
    if not use_raw:
        wm = db.meta_get("wm_ping_m5")
        wm = int(wm) if wm is not None else start
        hi = min(end, wm)
        if hi > start:
            rows += db.q("""SELECT %s b, AVG(rtt), MAX(rtt_max), AVG(jitter), AVG(loss)
                FROM ping_m5 WHERE target=? AND ts>=? AND ts<? GROUP BY b""" % b, (target, start, hi))
        raw_from = max(start, wm)
    if end > raw_from:
        rows += db.q("""SELECT %s b, AVG(rtt), MAX(rtt_max), AVG(jitter), AVG(loss)
            FROM ping_raw WHERE target=? AND ts>=? AND ts<? GROUP BY b""" % b, (target, raw_from, end))
    m = {}
    for r in rows:
        m[int(r[0])] = [round(x, 2) if isinstance(x, float) else x for x in r[1:]]
    pts = [[k] + m[k] for k in sorted(m)]
    rtts = [p[1] for p in pts if p[1] is not None]
    losses = [p[4] for p in pts if p[4] is not None]
    return {"step": step, "start": start, "end": end, "points": pts,
            "stats": {"rtt_avg": sum(rtts) / len(rtts) if rtts else None,
                      "rtt_p95": percentile(rtts, 95),
                      "loss_avg": sum(losses) / len(losses) if losses else None}}


def usage(db, cfg, rid, idxs, now=None):
    now = int(now or time.time())
    idxs = [str(i) for i in idxs if str(i).isdigit()][:32]
    off = int(cfg["tz_offset_min"]) * 60
    if not idxs:
        return {"daily": [], "monthly": [], "today": None, "month": None}
    ph = ",".join("?" * len(idxs))
    today = time.strftime("%Y-%m-%d", time.gmtime(now + off))
    d0 = time.strftime("%Y-%m-%d", time.gmtime(now + off - 400 * 86400))
    days = {}
    for day, bi, bo in db.q("""SELECT day, SUM(bin), SUM(bout) FROM usage_daily WHERE rid=? AND idx IN (%s)
            AND day>=? GROUP BY day""" % ph, [rid] + idxs + [d0]):
        days[day] = [bi or 0, bo or 0]
    wm = db.meta_get("wm_if_m1")
    tail_from = int(wm) if wm is not None else now - 86400
    for day, bi, bo in db.q("""SELECT date(ts+?, 'unixepoch') d, SUM(bin), SUM(bout) FROM if_raw
            WHERE rid=? AND idx IN (%s) AND ts>=? GROUP BY d""" % ph, [off, rid] + idxs + [tail_from]):
        cur = days.setdefault(day, [0, 0])
        cur[0] += bi or 0
        cur[1] += bo or 0
    months = {}
    for day, (bi, bo) in days.items():
        m = months.setdefault(day[:7], [0, 0])
        m[0] += bi
        m[1] += bo
    daily = [{"day": d, "bin": days[d][0], "bout": days[d][1]} for d in sorted(days)][-62:]
    monthly = [{"month": k, "bin": months[k][0], "bout": months[k][1]} for k in sorted(months)][-13:]
    t = days.get(today, [0, 0])
    mo = months.get(today[:7], [0, 0])
    return {"daily": daily, "monthly": monthly, "today": {"day": today, "bin": t[0], "bout": t[1]},
            "month": {"month": today[:7], "bin": mo[0], "bout": mo[1]}}
