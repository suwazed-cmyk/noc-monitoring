#!/usr/bin/env python3
"""
NOC Monitor untuk MikroTik — multi-router, SNMP v2c, ping/latency, alert Telegram/Webhook, SQLite multi-tier.
Hanya Python standard library (tanpa pip). Jalankan:  python3 monitor.py
Konfigurasi: config.json di folder yang sama (dibuat/dimigrasi otomatis).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from nocmon.app import main  # noqa: E402

if __name__ == "__main__":
    main()
