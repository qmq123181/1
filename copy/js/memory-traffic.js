// 内存流量监控 v2.4.0
// 只依赖普通 HTTP API：GET /v1/metrics（Prometheus 文本）、/v1/traffic/speed、/v1/profiles/current
// 不再使用 /v1/mcp（iOS 上 MCP 属功能订阅，未解锁返回 403），因此不需要 http-api-mcp = true。
// 面板注册名与脚本返回的 title 必须一致：两者都是「内存流量监控」。
(function () {
    'use strict';

    var VERSION = 'v2.4.0';
    var TITLE = '内存流量监控';
    var REF = 50 * 1024 * 1024;
    var MB = 1024 * 1024;

    var slots = 3, closed = false, out = {};
    setTimeout(function () { render(); }, 7000);

    function fmtBytes(n) {
        if (n == null || isNaN(n)) return '—';
        var v = Number(n);
        if (v < 1024) return v + ' B';
        if (v < MB) return (v / 1024).toFixed(0) + ' KB';
        if (v < 1024 * MB) return (v / MB).toFixed(1) + ' MB';
        return (v / 1024 / MB).toFixed(2) + ' GB';
    }
    function fmtSpeed(n) {
        if (n == null || isNaN(n)) return '—';
        return fmtBytes(n) + '/s';
    }
    function fmtDur(s) {
        if (s == null || isNaN(s)) return '—';
        s = Math.floor(s);
        var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
        if (d) return d + '天' + h + '时' + m + '分';
        if (h) return h + '时' + m + '分';
        return m + '分' + (s % 60) + '秒';
    }
    function bar(used) {
        var n = Math.max(0, Math.min(10, Math.round(used / REF * 10))), s = '', i;
        for (i = 0; i < 10; i++) s += i < n ? '█' : '░';
        return s;
    }
    function pad(v) { return ('0' + v).slice(-2); }
    function get(path, cb) {
        try {
            $httpAPI('GET', path, null, function (r) { cb(r, null); });
        } catch (e) {
            cb(null, (e && e.message) ? e.message : '调用失败');
        }
    }
    function tick() { slots -= 1; if (slots <= 0) render(); }
    function asText(r) {
        if (typeof r === 'string') return r;
        try { return JSON.stringify(r); } catch (e) { return ''; }
    }

    get('/v1/metrics', function (r, err) {
        var d = { err: err || null };
        if (!d.err) {
            var t = asText(r);
            if (t.indexOf('surge_') < 0) {
                d.err = '响应格式异常';
            } else {
                var m = /^surge_memory_bytes\s+([0-9eE.+-]+)/m.exec(t);
                var u = /^surge_uptime_seconds\s+([0-9eE.+-]+)/m.exec(t);
                d.mem = m ? Number(m[1]) : null;
                d.up = u ? Number(u[1]) : null;
                d.ifs = {};
                var re = /surge_interface_(in|out)_bytes_total\{interface="([^"]+)"\}\s+([0-9eE.+-]+)/g, mm;
                while ((mm = re.exec(t)) !== null) {
                    var k = mm[2];
                    if (!d.ifs[k]) d.ifs[k] = { in: 0, out: 0 };
                    d.ifs[k][mm[1]] = Number(mm[3]);
                }
            }
        }
        out.metrics = d;
        tick();
    });

    get('/v1/traffic/speed', function (r, err) {
        var d = { err: err || null };
        if (!d.err) {
            var j = r;
            if (typeof r === 'string') { try { j = JSON.parse(r); } catch (e) { j = null; } }
            if (j && typeof j === 'object') {
                d.in = Number(j['in']);
                d.out = Number(j['out']);
            } else {
                d.err = '响应格式异常';
            }
        }
        out.speed = d;
        tick();
    });

    get('/v1/profiles/current?sensitive=0', function (r, err) {
        var d = { err: err || null, ts: [] };
        if (!d.err) {
            var t = asText(r), re = /^\[Tailscale([^\]\r\n]*)\]/gim, mm;
            while ((mm = re.exec(t)) !== null) d.ts.push(mm[1].trim() || '(未命名)');
        }
        out.profile = d;
        tick();
    });

    function render() {
        if (closed) return;
        closed = true;
        var L = [];
        var mt = out.metrics || { err: '超时' };
        var sp = out.speed || { err: '超时' };
        var pf = out.profile || { err: '超时' };

        L.push('【运行状态】');
        if (mt.err) {
            L.push('内存：' + mt.err);
            L.push('运行：' + mt.err);
        } else {
            L.push('内存：' + fmtBytes(mt.mem) + (mt.mem == null ? '' : '  ' + bar(mt.mem)));
            L.push('刻度：50 MiB 参考');
            L.push('运行：' + fmtDur(mt.up));
            if (mt.up != null) {
                var t0 = new Date(Date.now() - mt.up * 1000);
                L.push('启动：约 ' + pad(t0.getHours()) + ':' + pad(t0.getMinutes()));
            }
        }

        L.push('');
        L.push('【接口流量】');
        L.push('速率：↓ ' + fmtSpeed(sp['in']) + '  ↑ ' + fmtSpeed(sp.out) + (sp.err ? '（' + sp.err + '）' : ''));
        if (mt.ifs) {
            var ti = 0, to = 0;
            var rows = [];
            Object.keys(mt.ifs).forEach(function (n) {
                if (n === 'lo0' || n === 'lo') return;
                var o = mt.ifs[n];
                ti += o.in; to += o.out;
                rows.push({ n: n, i: o.in, o: o.out, s: o.in + o.out });
            });
            rows.sort(function (a, b) { return b.s - a.s; });
            L.push('计数：↓ ' + fmtBytes(ti) + '  ↑ ' + fmtBytes(to) + '（非回环合计）');
            rows.slice(0, 3).forEach(function (r) {
                L.push(r.n + '：↓ ' + fmtBytes(r.i) + '  ↑ ' + fmtBytes(r.o));
            });
            if (!rows.length) L.push('接口：无数据');
        } else {
            L.push('计数：' + (mt.err || '读取失败'));
        }

        L.push('');
        L.push('【Tailscale】');
        if (pf.err) L.push('配置：' + pf.err);
        else if (!pf.ts.length) L.push('未发现 Tailscale 段');
        else L.push('策略：' + pf.ts.join('、'));

        var now = new Date();
        L.push('');
        L.push(VERSION + ' · ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()));

        $done({
            title: TITLE,
            content: L.join('\n'),
            icon: 'speedometer',
            'icon-color': '#0A84FF'
        });
    }
})();
