import os, sys, json, time, math, wave, subprocess, urllib.parse, asyncio, requests, numpy as np, edge_tts

OUT="out"
os.makedirs(OUT+"/tmp", exist_ok=True)
cfg=json.load(open(sys.argv[1]))
scenes=cfg["scenes"]
voice=cfg.get("voice","en-IN-PrabhatNeural")
rate=cfg.get("rate","-8%")
xf=float(cfg.get("transition",0.5))
FPS=30
n=len(scenes)

def dl_image(prompt, path, seed):
    q=urllib.parse.quote(prompt, safe='')
    url=f"https://image.pollinations.ai/prompt/{q}?width=1080&height=1920&model=flux&nologo=true&seed={seed}"
    for a in range(6):
        try:
            r=requests.get(url, timeout=120)
            if r.status_code==200 and len(r.content)>20000:
                open(path,"wb").write(r.content); print("img ok", path); return
            print("img retry", r.status_code, len(r.content))
        except Exception as e:
            print("img err", e)
        time.sleep(6)
    raise RuntimeError("image failed: "+path)

async def tts(text, path):
    c=edge_tts.Communicate(text, voice, rate=rate)
    await c.save(path)

durs=[float(s.get("dur",4.5)) for s in scenes]
offsets=[0.0]
for i in range(1,n):
    offsets.append(offsets[-1]+durs[i-1]-xf)
total=offsets[-1]+durs[-1]

for i,s in enumerate(scenes):
    img=f"{OUT}/tmp/scene_{i}.png"
    mp3=f"{OUT}/tmp/vo_{i}.mp3"
    dl_image(s["prompt"], img, 100+i*7)
    asyncio.run(tts(s["vo"], mp3))
    N=int(round(durs[i]*FPS))
    if s.get("zoom","in")=="in":
        z=f"1.0+0.16*on/{N}"
    else:
        z=f"1.16-0.16*on/{N}"
    vf=(f"scale=1620:2880:force_original_aspect_ratio=increase,crop=1620:2880,"
        f"zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={N}:s=1080x1920:fps={FPS},"
        f"eq=contrast=1.08:saturation=1.08:brightness=0.005,vignette=PI/6,noise=alls=3:allf=t,format=yuv420p")
    subprocess.run(["ffmpeg","-nostdin","-y","-i",img,"-vf",vf,"-frames:v",str(N),
                    "-c:v","libx264","-preset","veryfast","-crf","18","-an",
                    f"{OUT}/tmp/sc_{i}.mp4"], check=True)
    print("scene ok", i)

def ts(s):
    h=int(s//3600); m=int((s%3600)//60); sec=s%60
    return f"{h}:{m:02d}:{sec:05.2f}"

ass=["[Script Info]","ScriptType: v4.00+","PlayResX: 1080","PlayResY: 1920","WrapStyle: 0","",
     "[V4+ Styles]",
     "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
     "Style: Main,Cinzel,58,&H00F2EFE9,&H00F2EFE9,&H80000000,&H00000000,0,0,0,0,100,100,1.5,0,1,0,2,5,80,80,0,1",
     "", "[Events]",
     "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
for i,s in enumerate(scenes):
    st=offsets[i]+0.25; en=offsets[i]+durs[i]-0.25
    txt=s["text"].replace("\\n","\\N").replace("\n","\\N")
    ass.append(f"Dialogue: 0,{ts(st)},{ts(en)},Main,,0,0,0,,{{\\fad(450,450)}}{txt}")
open(f"{OUT}/subs.ass","w").write("\n".join(ass))

sr=48000; ns=int(total*sr)
t=np.arange(ns)/sr
cold=(0.10*np.sin(2*np.pi*55*t)+0.07*np.sin(2*np.pi*82.4*t)+0.05*np.sin(2*np.pi*110*t))*(0.6+0.4*np.sin(2*np.pi*0.08*t))
warm_env=np.clip((t-8.0)/6.0,0,1)**1.5
warm=(0.12*np.sin(2*np.pi*110*t)+0.10*np.sin(2*np.pi*164.8*t)+0.08*np.sin(2*np.pi*220*t))*warm_env
rng=np.random.default_rng(7)
noise=rng.normal(0,1,ns).astype(np.float32)
k=400; kernel=np.ones(k)/k
low=np.convolve(noise,kernel,'same')*0.5
aud=(cold+low*0.35+warm)*0.55
for idx in range(1,n):
    i0=int(offsets[idx]*sr); ln=min(int(1.2*sr), ns-i0)
    if ln<=0: continue
    tt=np.arange(ln)/sr
    ping=(0.15*np.sin(2*np.pi*1800*tt)+0.10*np.sin(2*np.pi*2600*tt))*np.exp(-tt*6)
    burst=rng.normal(0,1,ln)*np.exp(-tt*9)*0.25
    thud=0.25*np.sin(2*np.pi*60*tt)*np.exp(-tt*5)
    aud[i0:i0+ln]+=(ping+burst+thud)*(0.7 if idx!=3 else 1.3)
aud=np.clip(aud,-0.9,0.9)
st=np.stack([aud,np.roll(aud,13)],axis=1)
pcm=(st*32767).astype(np.int16)
w=wave.open(f"{OUT}/bg.wav","wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes()); w.close()

cmd=["ffmpeg","-nostdin","-y"]
for i in range(n): cmd += ["-i",f"{OUT}/tmp/sc_{i}.mp4"]
cmd += ["-i",f"{OUT}/bg.wav"]
for i in range(n): cmd += ["-i",f"{OUT}/tmp/vo_{i}.mp3"]
fc=[]; vp="0:v"
for i in range(1,n):
    fc.append(f"[{vp}][{i}:v]xfade=transition=fade:duration={xf}:offset={offsets[i]}[v{i}]")
    vp=f"v{i}"
fc.append(f"[{vp}]ass={OUT}/subs.ass,format=yuv420p[vout]")
ai=1+n
fc.append(f"[{ai}:a]volume=0.85[bg]")
for i in range(n):
    ms=int(offsets[i]*1000)
    fc.append(f"[{ai+1+i}:a]volume=2.0,adelay={ms}|{ms}[a{i}]")
fc.append("[bg]"+"".join(f"[a{i}]" for i in range(n))+f"amix=inputs={n+1}:duration=first:dropout_transition=0,alimiter=limit=0.95[aout]")
cmd += ["-filter_complex",";".join(fc),"-map","[vout]","-map","[aout]",
        "-c:v","libx264","-profile:v","main","-level","4.0","-preset","veryfast","-crf","18","-g","30","-bf","0","-pix_fmt","yuv420p",
        "-c:a","aac","-b:a","192k","-movflags","+faststart",f"{OUT}/{cfg['name']}.mp4"]
subprocess.run(cmd, check=True)
open(f"{OUT}/caption.txt","w").write(cfg.get("caption",""))
print("DONE", total, "sec")
