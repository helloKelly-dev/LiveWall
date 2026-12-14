"""Anonymous public-page resolver for a bounded local browser experiment."""
import base64,gzip,hashlib,html,json,random,re,subprocess,urllib.parse,uuid,time,os
UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36'
def public_html(url):
    result=subprocess.run(['curl','-sS','-L','--max-time','18','--max-filesize','4000000','--compressed','-A',UA,url],capture_output=True,timeout=21)
    if result.returncode:raise ValueError('公开页面请求失败（curl %s）'%result.returncode)
    return result.stdout.decode('utf-8',errors='replace')

def public_json(url, *, method='GET', data=None, referer='https://www.douyu.com/'):
    args=['curl','-sS','-L','--fail','--max-time','18','--max-filesize','4000000','--compressed','-A',UA,'-H',f'Referer: {referer}']
    if method=='POST':
        args.extend(['-H','Origin: https://www.douyu.com','-H','Content-Type: application/x-www-form-urlencoded','--data-raw',urllib.parse.urlencode(data or {})])
    args.append(url)
    result=subprocess.run(args,capture_output=True,timeout=21)
    if result.returncode:raise ValueError('公开接口请求失败（curl %s）'%result.returncode)
    try:return json.loads(result.stdout.decode('utf-8',errors='replace'))
    except ValueError:raise ValueError('公开接口返回格式异常')
def chunks(page):
    values=[]
    for m in re.finditer(r'self\.__[a-z_]+\.push\((\[.*?\])\)\s*;?\s*</script>',page,re.S):
        try:values.extend(x for x in json.loads(m.group(1)) if isinstance(x,str))
        except (ValueError,TypeError):pass
    return values

def room_data(page):
    decoder=json.JSONDecoder();found=[]
    for chunk in chunks(page):
        for m in re.finditer(r'"roomStore"\s*:',chunk):
            try:
                store=decoder.raw_decode(chunk[m.end():].lstrip())[0]
                room=store.get('roomInfo',{}).get('room',{})
                if room:found.append(room)
            except (ValueError,AttributeError):pass
    if not found:raise ValueError('公开页面未提供可读取的直播房间数据')
    return found[-1]
def decode_sdk(value):
    if isinstance(value,dict):return value
    for candidate in [value,urllib.parse.unquote(value or '')]:
        try:return json.loads(candidate)
        except (ValueError,TypeError):pass
        try:return json.loads(gzip.decompress(base64.b64decode(candidate)))
        except Exception:pass
    return {}
def anchor_info(name='',avatar=''):
    name=html.unescape(str(name or '')).strip()[:80]
    avatar=html.unescape(str(avatar or '')).strip()
    if avatar.startswith('//'):avatar='https:'+avatar
    if avatar.startswith('http://'):avatar='https:'+avatar[7:]
    if not avatar.startswith('https://'):avatar=''
    return {'name':name,'avatar':avatar}

def json_string_field(text,key):
    match=re.search(r'"'+re.escape(key)+r'"\s*:\s*("(?:\\.|[^"\\])*")',text)
    if match:
        try:return json.loads(match.group(1))
        except ValueError:pass
    return ''

def resolve_douyin(room_id):
    if not re.fullmatch(r'\d{4,20}',room_id):raise ValueError('请输入抖音直播间长链接中的数字房间号')
    room=room_data(public_html('https://live.douyin.com/'+room_id))
    if room.get('status')!=2:raise ValueError('该公开直播间当前未开播')
    stream=room.get('stream_url')or{};streams=[];seen=set()
    def add(quality,kind,url,source):
        if not isinstance(url,str) or not url.startswith(('http://','https://')):return
        # Test HTTPS transport; do not disable TLS validation or invent auth data.
        url='https:'+url[5:] if url.startswith('http:') else url
        host=urllib.parse.urlsplit(url).hostname or ''
        if not host.endswith(('.douyincdn.com','.douyin.com','.douyinliving.com','.zjcdn.com','.bytecdn.cn','.bytedance.com')):return
        if url in seen:return
        seen.add(url);streams.append({'quality':quality,'type':kind,'url':url,'host':host,'source':source})
    sdk=decode_sdk((stream.get('live_core_sdk_data')or{}).get('pull_data',{}).get('stream_data',''))
    for quality,variants in (sdk.get('data')or{}).items():
        main=variants.get('main')or{}
        for kind in ['flv','hls']:add(quality,kind,main.get(kind),'sdk')
    for kind,key in [('flv','flv_pull_url'),('hls','hls_pull_url_map')]:
        for quality,url in (stream.get(key)or{}).items():add(quality,kind,url,'page')
    if not streams:raise ValueError('房间在播，但公开页面没有可用于本次实验的播放源')
    owner=room.get('owner') or {};avatars=(owner.get('avatar_thumb') or {}).get('url_list') or []
    return {'room':room_id,'title':room.get('title','公开直播间'),'anchor':anchor_info(owner.get('nickname'),avatars[0] if avatars else ''),'streams':streams}

def douyu_room(page):
    text=html.unescape(page).replace('\\"','"')
    found=[]
    for marker in re.finditer(r'(?:(?:"|\\")?roomInfo(?:"|\\")?)\s*:\s*',text):
        snippet=text[marker.end():marker.end()+14000]
        rid=re.search(r'(?:(?:"|\\")?room_id(?:"|\\")?)\s*:\s*(\d+)',snippet)
        if not rid:continue
        status=re.search(r'(?:(?:"|\\")?show_status(?:"|\\")?)\s*:\s*(\d+)',snippet)
        name=json_string_field(snippet,'owner_name') or json_string_field(snippet,'nickname')
        avatar=json_string_field(snippet,'owner_avatar') or json_string_field(snippet,'avatar')
        found.append({'room_id':rid.group(1),'show_status':int(status.group(1)) if status else 0,'room_name':json_string_field(snippet,'room_name'),'anchor':anchor_info(name,avatar)})
    if not found:raise ValueError('公开页面未提供可读取的斗鱼房间数据')
    return found[-1]

def douyu_sign(room_id,did,tt,script):
    helper=os.path.abspath(os.path.join(os.path.dirname(__file__),'douyu-sign.cjs'))
    # Page-provided code gets no inherited secrets, file writes or child processes.
    # Only this helper file is readable; the parent enforces a process timeout.
    result=subprocess.run(['node','--permission','--allow-fs-read='+helper,helper],env={'PATH':os.environ.get('PATH','/usr/bin:/bin')},input=json.dumps({'room':room_id,'did':did,'tt':tt,'script':script}),text=True,capture_output=True,timeout=12)
    if result.returncode:raise ValueError('斗鱼播放签名执行失败，请确认 Node.js 22.14+ 可用')
    try:return json.loads(result.stdout)['query']
    except (ValueError,KeyError,TypeError):raise ValueError('斗鱼播放签名返回异常')

def douyu_play(room_id,params,referer):
    payload=public_json(f'https://www.douyu.com/lapi/live/getH5Play/{room_id}',method='POST',data=params,referer=referer)
    if payload.get('error') not in (0,'0',None):raise ValueError(payload.get('msg') or '斗鱼播放接口暂不可用')
    data=payload.get('data') or {};url=data.get('rtmp_url');live=data.get('rtmp_live')
    if not isinstance(url,str) or not isinstance(live,str):raise ValueError('斗鱼未返回播放地址')
    return urllib.parse.urljoin(url.rstrip('/')+'/',live)

def resolve_douyu(room_id):
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',room_id):raise ValueError('请输入有效的斗鱼房间号或房间链接')
    referer='https://www.douyu.com/'+room_id
    room=douyu_room(public_html(referer))
    if int(room.get('show_status') or 0)!=1:raise ValueError('该斗鱼直播间当前未开播')
    room_id=room['room_id']
    did=uuid.uuid4().hex;tt=str(int(time.time()))
    config=public_json(f'https://www.douyu.com/swf_api/homeH5Enc?rids={urllib.parse.quote(room_id)}',referer=referer)
    script=((config.get('data') or {}).get('room'+room_id))
    if not isinstance(script,str):raise ValueError('斗鱼未返回播放签名配置')
    signed=urllib.parse.parse_qs(douyu_sign(room_id,did,tt,script),keep_blank_values=True)
    params={k:v[0] for k,v in signed.items() if v};params.update({'cdn':'tct-h5','did':did,'tt':tt,'rate':'0'})
    first=douyu_play(room_id,params,referer)
    streams=[];seen=set()
    def add(quality,url):
        host=urllib.parse.urlsplit(url).hostname or ''
        if not host.endswith(('.douyucdn.cn','.douyucdn2.cn','.douyucdn.com')) or url in seen:return
        seen.add(url);streams.append({'quality':quality,'type':'flv','url':url,'host':host,'source':'douyu-h5'})
    add('ORIGIN',first)
    info=public_json(f'https://www.douyu.com/lapi/live/getH5Play/{room_id}',method='POST',data=params,referer=referer).get('data') or {}
    for rate in info.get('multirates') or []:
        if not isinstance(rate,dict) or str(rate.get('rate','0'))=='0':continue
        next_params={**params,'rate':str(rate.get('rate'))}
        try:add(str(rate.get('name') or rate.get('bit') or rate.get('rate')),douyu_play(room_id,next_params,referer))
        except ValueError:continue
    if not streams:raise ValueError('房间在播，但斗鱼没有返回可用播放源')
    return {'room':room_id,'title':room.get('room_name') or '斗鱼直播间','anchor':room['anchor'],'streams':streams}

def page_object(page,pattern,message):
    match=re.search(pattern,page)
    if match:
        try:return json.JSONDecoder().raw_decode(page[match.end():].lstrip())[0]
        except ValueError:pass
    raise ValueError(message)

def optional_page_object(page,pattern):
    try:return page_object(page,pattern,'')
    except ValueError:return {}

def resolve_huya(room_id):
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',room_id):raise ValueError('请输入有效的虎牙房间链接')
    page=public_html('https://www.huya.com/'+room_id)
    room=page_object(page,r'\bTT_ROOM_DATA\s*=\s*','公开页面未提供可读取的虎牙房间数据')
    if room.get('state')=='OFF':raise ValueError('该虎牙直播间当前未开播')
    data=page_object(page,r'\bstream\s*:\s*','虎牙公开页面暂未提供播放源，请稍后重连')
    streams=[];qualities=set()
    rates=data.get('vMultiStreamInfo') or [{'sDisplayName':'原画','iBitRate':0}]
    # Anonymous public-player parameters, as in yt-dlp's Huya extractor.
    # The page's initial wsSecret alone only returns the first FLV segment.
    for group in data.get('data') or []:
        for source in group.get('gameStreamInfoList') or []:
            base=source.get('sFlvUrl','');name=source.get('sStreamName','');query=source.get('sFlvAntiCode','')
            host=urllib.parse.urlsplit(base).hostname or ''
            if not host.endswith('.huya.com') or not name or not query:continue
            base=base.replace('http://','https://',1).rstrip('/')
            params=dict(urllib.parse.parse_qsl(html.unescape(query)))
            if params.get('fm'):
                ct=int(params['wsTime'],16)+random.random()
                presenter=int(source.get('lPresenterUid') or 0)
                uid=int(ct%1e7*1e6%0xffffffff) if name.startswith(str(presenter)) else presenter
                rotated=(uid&0xffffffff00000000)|((uid&0xffffffff)>>24)|((uid&0xffffff)<<8)
                params.update({'u':str(rotated),'seqid':str(int(ct*1000)+uid),'ver':'1','uuid':str(int(ct%1e7*1e6%0xffffffff)),'t':'100'})
                prefix=base64.b64decode(params['fm']).decode().split('_',1)[0]
                digest=hashlib.md5('|'.join([params['seqid'],params['ctype'],params['t']]).encode()).hexdigest()
                params['wsSecret']=hashlib.md5('_'.join([prefix,params['u'],name,digest,params['wsTime']]).encode()).hexdigest()
            for rate in sorted(rates,key=lambda x:int(x.get('iBitRate') or 0) or 999999):
                bitrate=int(rate.get('iBitRate') or 0)
                quality=str(rate.get('sDisplayName') or '原画')
                if quality in qualities:continue
                url=base+'/'+urllib.parse.quote(name,safe='')+'.flv?'+urllib.parse.urlencode({**params,'ratio':bitrate})
                qualities.add(quality)
                streams.append({'quality':quality,'type':'flv','url':url,'host':host,'source':'huya-page'})
    if not streams:raise ValueError('虎牙公开页面暂未提供可用播放源')
    profile=optional_page_object(page,r'\bTT_PROFILE_INFO\s*=\s*')
    return {'room':room_id,'title':room.get('introduction') or room.get('roomName') or '虎牙 '+room_id,'anchor':anchor_info(profile.get('nick') or profile.get('nickname'),profile.get('avatar')),'streams':streams}

def resolve_kuaishou(room_id):
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',room_id):raise ValueError('请输入有效的快手直播间链接')
    # Both public room domains identify the same room; use the canonical .cn endpoint.
    page=public_html('https://live.kuaishou.cn/u/'+room_id)
    marker=re.search(r'"playList"\s*:',page)
    if not marker:raise ValueError('快手公开页面暂不可读取，请稍后重连或去原站查看')
    section=page[marker.end():]
    living=re.search(r'"isLiving"\s*:\s*(true|false)',section)
    if living and living.group(1)=='false':raise ValueError('该快手直播间当前未开播')
    # Decode only liveStream: other state fields contain JS undefined, not JSON.
    stream=page_object(section,r'^\s*\[\s*\{\s*"liveStream"\s*:\s*','快手公开页面暂未提供播放源，请稍后重连')
    variants=((stream.get('playUrls') or {}).get('h264') or {}).get('adaptationSet',{}).get('representation') or []
    streams=[]
    for variant in variants:
        url=variant.get('url','');host=urllib.parse.urlsplit(url).hostname or ''
        if not host.endswith(('.yximgs.com','.gifshow.com','.kwaicdn.com','.ksyuncdn.com')):continue
        if not url.startswith(('https://','http://')):continue
        streams.append({'quality':str(variant.get('name') or variant.get('qualityType') or '高清'),'type':'flv','url':url.replace('http://','https://',1),'host':host,'source':'kuaishou-page'})
    if not streams:raise ValueError('快手公开页面暂未提供可用播放源')
    title=re.search(r'<title[^>]*>(.*?)</title>',page,re.S)
    author=optional_page_object(section,r'"author"\s*:\s*')
    return {'room':room_id,'title':html.unescape(title.group(1)).replace('-快手直播','').strip() if title else '快手 '+room_id,'anchor':anchor_info(author.get('name'),author.get('avatar')),'streams':streams}

def resolve(room_id,platform='douyin'):
    if platform=='huya':return resolve_huya(room_id)
    if platform=='kuaishou':return resolve_kuaishou(room_id)
    if platform=='douyu':return resolve_douyu(room_id)
    if platform=='douyin':return resolve_douyin(room_id)
    raise ValueError('暂不支持该直播平台')
def discover():
    page=public_html('https://live.douyin.com/');text='\n'.join(chunks(page))+'\n'+page.replace('\\"','"')
    ids=[]
    for pattern in [r'"web_rid"\s*:\s*"(\d{4,20})"',r'live\.douyin\.com/(\d{4,20})']:
        for value in re.findall(pattern,text):
            if value not in ids:ids.append(value)
    return ids[:12]
if __name__=='__main__':
    import sys
    if len(sys.argv)>1:
        value=resolve(sys.argv[1],sys.argv[2] if len(sys.argv)>2 else 'douyin');print(json.dumps({'room':value['room'],'title':value['title'],'streams':[{k:v for k,v in s.items() if k!='url'} for s in value['streams']]},ensure_ascii=False))
    else:print(json.dumps(discover()))
