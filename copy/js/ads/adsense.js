// 广告联盟：穿山甲（含 -b/-1 等接入机变体、is.snssdk.com）/ 优量汇 / 快手联盟
// 做法：把广告 SDK 的拉取接口返回值改成“无填充”错误码，SDK 侧就不会渲染广告位。
(function () {
    const url = $request.url;
    const method = $request.method;
    const rest = url.replace(/^https?:\/\//, '');
    const host = rest.split('/')[0];
    const path = '/' + rest.split('/').slice(1).join('/');

    if (!$response.body) {
        // 穿山甲有概率返回空 body
        console.log('广告联盟：$response.body 为空');
        $done({});
        return;
    }

    let body;
    try {
        body = JSON.parse($response.body);
    } catch (e) {
        console.log('广告联盟：响应非 JSON，原样放行');
        $done({});
        return;
    }

    const isPangolinHost = host === 'is.snssdk.com' || /^api-access\.pangolin-sdk-toutiao[\w-]*\.com$/.test(host);
    const isPangolinApi = isPangolinHost && path.indexOf('/api/ad/union/sdk/') === 0;

    if (isPangolinApi && method === 'POST') {
        console.log('穿山甲-get_ads');
        if (!body.message) {
            // 错误码 https://www.csjplatform.com/supportcenter/5421
            if (!('status_code' in body)) {
                console.log('穿山甲：message/status_code 字段异常，原样放行');
            } else {
                console.log('穿山甲：广告为空，原样放行');
            }
        } else {
            body = {
                'request_id': 'F5617E54-3FF4-4052-9B09-4227D09B5105',
                'status_code': 20001,
                'reason': 112,
                'desc': '该代码位请求量过大且消耗过低，因此填充率控制在10%以内，该策略每日生效，如果当天该代码位的消耗上涨或请求量小于5000，则次日不会命中该策略'
            };
            console.log('穿山甲：已置为无填充');
        }
    } else if (host === 'mi.gdt.qq.com' && method === 'GET') {
        console.log('优量汇');
        if ('ret' in body) {
            if (body.ret === 0) {
                // https://developers.adnet.qq.com/doc/android/union/union_debug#sdk%20%E9%94%99%E8%AF%AF%E7%A0%81
                body.ret = 102006;
                console.log('优量汇：已置为 102006');
            }
        } else {
            console.log('优量汇：响应无 ret 字段，原样放行');
        }
    } else if (/^open\.e\.kuaishou\.(com|cn)$/.test(host) && method === 'POST') {
        console.log('快手联盟');
        if (body.result === 1) {
            // 错误码 https://u.kuaishou.com/home/detail/1158
            body.result = 40003;
            console.log('快手联盟：已置为 40003');
        }
    } else {
        console.log('广告联盟：未匹配分支 ' + method + ' ' + url);
    }

    $done({ body: JSON.stringify(body) });
})();
