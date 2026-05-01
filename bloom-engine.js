/**
 * Bloom Engine v2.0 — 触手生花
 * 使用示例：<script src="bloom-engine.js"></script>
 * 全局控制：BloomEngine.enable() / BloomEngine.disable() / BloomEngine.toggle()
 * @溯日终章出品
 */

(function(global) {
    'use strict';

    // ── 动态配置 ──
    const isMobile = /Mobi|Android/i.test(navigator.userAgent) || window.innerWidth < 768;
    const CONFIG = {
        maxDPR: isMobile ? 1.5 : 2,
        maxFlowers: isMobile ? 60 : 100,
        maxParticles: isMobile ? 40 : 70,
        maxDissolve: isMobile ? 200 : 350,        // 消散粒子上限
        fadeBase: 0.012,
        isMobile
    };

    const state = {
        enabled: true,
        W: 0, H: 0, DPR: 1,
        lastTime: 0,
        flowerCount: 0,
        particleCount: 0
    };

    let canvas, ctx;
    let els = {};

    // ── DOM 获取 ──
    function cacheElements() {
        canvas = document.getElementById('bloom-engine');
        if (!canvas) return false;
        ctx = canvas.getContext('2d', { alpha: true });
        els.toggle = document.getElementById('bloomToggle');
        els.hint = document.getElementById('bloomHint');
        els.flowerCount = document.getElementById('flowerCount');
        els.particleCount = document.getElementById('particleCount');
        els.stats = document.getElementById('bloomStats');
        return true;
    }

    // ── 对象池 ──
    class Pool {
        constructor(factory, size = 80) {
            this.items = [];
            this.active = [];
            for (let i = 0; i < size; i++) this.items.push(factory());
        }
        alloc() { return this.items.pop() || this.factory(); }
        free(obj) { obj.life = 0; obj.fadingOut = false; this.items.push(obj); }
        clear() { while (this.active.length) this.free(this.active.pop()); }
    }

    function createFlower() {
        return {
            x:0,y:0, vx:0,vy:0, life:1, age:0, phase:'grow',
            hue:0, size:0, baseRotation:0, rotation:0,
            swayPhase:0, swaySpeed:0, swayAmp:0,
            currentSwaySpeed:0, currentSwayAmp:0,
            scale:0, type:0, reboundCount:0,
            dissolving: false, dissolveTimer: 0
        };
    }

    const flowerPool = new Pool(createFlower, 80);
    const trailParticles = [];
    const dissolveParticles = [];

    // ── 颜色工具 ──
    function naturalHue() {
        const p = [[340,360],[0,25],[25,45],[45,65],[280,320],[260,280]];
        const b = p[Math.floor(Math.random()*p.length)];
        return b[0] + Math.random()*(b[1]-b[0]);
    }

    function easeOutBack(t) {
        const c1 = 1.70158, c3 = c1 + 1;
        return 1 + c3*Math.pow(t-1,3) + c1*Math.pow(t-1,2);
    }

    // ── 花瓣绘制 ──
    function drawPetal(ctx, w, l, hue, bright, curve) {
        ctx.beginPath();
        ctx.moveTo(0,0);
        ctx.bezierCurveTo(w*0.5,-l*0.3, w*curve,-l*0.75, 0,-l);
        ctx.bezierCurveTo(-w*curve,-l*0.75, -w*0.5,-l*0.3, 0,0);
        const g = ctx.createLinearGradient(0,0,0,-l);
        g.addColorStop(0,`hsl(${hue},85%,${bright-25}%)`);
        g.addColorStop(0.4,`hsl(${hue},80%,${bright}%)`);
        g.addColorStop(1,`hsl(${hue},60%,${bright+20}%)`);
        ctx.fillStyle = g; ctx.fill();
        ctx.strokeStyle = `hsla(${hue},50%,${bright-40}%,0.25)`;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(0,-l*0.15);
        ctx.quadraticCurveTo(w*0.08,-l*0.5,0,-l*0.88);
        ctx.stroke();
    }

    function drawRose(ctx,f,s) { /* 同上，无变化 */ }
    function drawDaisy(ctx,f,s) { /* 同上 */ }
    function drawSakura(ctx,f,s) { /* 同上 */ }

    function drawFlower(ctx, f) {
        if (f.life <= 0 || f.fadingOut) return;
        let ds = f.scale, da = 1;
        if (f.dissolving) {
            ds *= (1 - f.dissolveTimer);
            da = 1 - f.dissolveTimer;
            if (f.dissolveTimer >= 1) return;
        }
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rotation);
        ctx.globalAlpha = da * (f.life<0.3 ? f.life/0.3 : 1);
        const s = f.size * ds;
        if (f.phase==='bloom') {
            ctx.shadowColor = `hsla(${f.hue},80%,60%,0.3)`;
            ctx.shadowBlur = 14 * ds;
        }
        if (f.type===0) drawRose(ctx,f,s);
        else if (f.type===1) drawDaisy(ctx,f,s);
        else drawSakura(ctx,f,s);
        ctx.restore();
    }

    // ── 花朵生成 ──
    function spawnFlower(x,y,vx,vy) {
        if (!state.enabled || flowerPool.active.length>=CONFIG.maxFlowers) return;
        const f = flowerPool.alloc();
        f.x=x; f.y=y;
        f.vx=vx*0.05+(Math.random()-0.5)*0.4;
        f.vy=vy*0.05+(Math.random()-0.5)*0.4;
        f.life=1; f.age=0; f.phase='grow';
        f.hue=naturalHue();
        f.size=14+Math.random()*8;
        f.type=Math.floor(Math.random()*3);
        f.baseRotation=Math.random()*Math.PI*2;
        f.swayPhase=Math.random()*Math.PI*2;
        f.swaySpeed=0.0008+Math.random()*0.0012;
        f.swayAmp=0.08+Math.random()*0.12;
        f.rotation=f.baseRotation; f.scale=0;
        f.reboundCount=0;
        f.currentSwaySpeed=f.swaySpeed;
        f.currentSwayAmp=f.swayAmp;
        f.dissolving=false; f.dissolveTimer=0;
        flowerPool.active.push(f);
    }

    function spawnBurst(x,y) {
        if(!state.enabled) return;
        for(let i=0;i<5;i++){
            const a=Math.random()*Math.PI*2, sp=1+Math.random()*2;
            spawnFlower(x+Math.cos(a)*6, y+Math.sin(a)*6, Math.cos(a)*sp, Math.sin(a)*sp);
        }
    }

    // ── 消散粒子（重构版）─
    function spawnDissolveAt(f) {
        if (dissolveParticles.length > CONFIG.maxDissolve) return;
        const count = Math.min(Math.floor(18 + f.size*1.2), 50);
        const hueBase = f.hue;
        for (let i=0; i<count; i++) {
            const angle = Math.random()*Math.PI*2;
            const speed = 0.6 + Math.random()*1.4;
            const sinFreq = 0.05+Math.random()*0.08;
            const sinAmp = 0.5+Math.random()*1.5;
            const hueShift = (Math.random()-0.5)*25;
            const light = 55 + Math.random()*30 + (Math.random()-0.5)*30;
            dissolveParticles.push({
                x: f.x, y: f.y,
                vx: Math.cos(angle)*speed,
                vy: Math.sin(angle)*speed - 1.5,
                life: 1,
                hue: (hueBase + hueShift + 360) % 360,
                size: 1.5 + Math.random()*3.2,
                sinFreq, sinAmp,
                light,
                fadeSpeed: CONFIG.fadeBase * (0.7 + Math.random()*0.8)
            });
        }
    }

    function updateFlower(f, dt) {
        if (f.dissolving) {
            f.dissolveTimer += dt * 0.001;
            if (f.dissolveTimer >= 1) {
                const i = flowerPool.active.indexOf(f);
                if (i!==-1) { flowerPool.active.splice(i,1); flowerPool.free(f); }
                return false;
            }
            return true;
        }

        f.age += dt;
        f.x += f.vx; f.y += f.vy;
        f.vx *= 0.992; f.vy *= 0.992; f.vy += 0.025;

        let speed = f.currentSwaySpeed, amp = f.currentSwayAmp;
        if (f.phase==='fall' || f.phase==='fade') {
            speed *= 0.98; amp *= 0.98;
            f.currentSwaySpeed = speed; f.currentSwayAmp = amp;
        }
        f.rotation = f.baseRotation + Math.sin(f.age*speed + f.swayPhase)*amp;

        if (f.phase==='grow') {
            const t = f.age/350;
            f.scale = t>=1 ? 1 : easeOutBack(t);
            if (t>=1) f.phase='bloom';
        } else if (f.phase==='bloom') {
            f.scale = 1 + Math.sin(f.age*0.0018)*0.04;
            if (f.age>3000) f.phase='fall';
        } else if (f.phase==='fall') {
            f.scale = 1;
            const ground = state.H - f.size*0.6;
            if (f.y > ground && f.vy > 0) {
                f.y = ground;
                if (f.reboundCount<2 && Math.abs(f.vy)>0.4) {
                    f.vy *= -0.55; f.vx *= 0.92;
                    f.reboundCount++;
                    f.currentSwayAmp = Math.min(amp*1.6,0.4);
                } else {
                    f.vy=0; f.vx*=0.92; f.currentSwayAmp=0.02;
                }
            }
            if (f.age>5500) f.phase='fade';
        } else if (f.phase==='fade') {
            if (!f.dissolving) {
                f.dissolving = true;
                f.dissolveTimer = 0;
                spawnDissolveAt(f);
            }
        }

        if (f.x<-50) f.x = state.W+50;
        if (f.x>state.W+50) f.x = -50;
        return true;
    }

    // ── 普通粒子 ──
    function spawnTrail(x,y,hue) {
        if (!state.enabled || trailParticles.length>CONFIG.maxParticles) return;
        const a=Math.random()*Math.PI*2, sp=0.3+Math.random()*0.7;
        trailParticles.push({
            x,y, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp-0.3,
            life:1, hue:hue??naturalHue(), size:1.5+Math.random()*2,
            fade:CONFIG.fadeBase*(0.8+Math.random()*0.8)
        });
    }

    // ── 绘制所有粒子 ──
    function drawAllParticles(ctx) {
        for (let i=trailParticles.length-1; i>=0; i--) {
            const p=trailParticles[i];
            p.x+=p.vx; p.y+=p.vy; p.vy+=0.003;
            p.life-=p.fade;
            if(p.life<=0){trailParticles.splice(i,1);continue;}
            ctx.save();
            ctx.globalAlpha=p.life*0.55;
            ctx.fillStyle=`hsla(${p.hue},90%,80%,${p.life})`;
            ctx.shadowColor=`hsla(${p.hue},80%,60%,0.4)`; ctx.shadowBlur=3;
            ctx.beginPath(); ctx.arc(p.x,p.y,p.size*p.life,0,Math.PI*2); ctx.fill();
            ctx.restore();
        }

        for (let i=dissolveParticles.length-1; i>=0; i--) {
            const p=dissolveParticles[i];
            p.x += p.vx + Math.sin(p.life*p.sinFreq+p.sinOffset)*0.3;
            p.y += p.vy;
            p.vy += 0.012;
            p.life -= p.fadeSpeed;
            if(p.life<=0){dissolveParticles.splice(i,1);continue;}

            const t = 1-p.life, sizeScale = Math.sin(t*Math.PI)*1.2+0.6;
            const r = p.size * sizeScale * p.life;
            if(r<0.15) continue;

            ctx.save();
            ctx.globalAlpha = p.life*0.65;
            const grad = ctx.createRadialGradient(p.x,p.y,r*0.1, p.x,p.y,r);
            grad.addColorStop(0,`hsla(${p.hue},90%,${p.light}%,0.9)`);
            grad.addColorStop(0.5,`hsla(${p.hue},70%,${p.light-10}%,0.6)`);
            grad.addColorStop(1,`hsla(${p.hue},50%,${p.light-20}%,0)`);
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.arc(p.x,p.y,r,0,Math.PI*2); ctx.fill();
            ctx.restore();
        }
    }

    // ── 交互 ──
    const pointers = new Map();
    function clearCanvas() {
        flowerPool.active.forEach(f=>{
            if(!f.dissolving){
                f.dissolving=true; f.dissolveTimer=0;
                spawnDissolveAt(f);
            }
        });
        trailParticles.length=0;
    }

    function onDown(e){ /* 同上 */ }
    function onMove(e){ /* 含轨迹粒子 */ }
    function onUp(e){ pointers.delete(e.pointerId); }
    function onWheel(e){ spawnBurst(e.clientX,e.clientY); }

    // ── 开关 ──
    function setEnabled(enabled) {
        state.enabled=enabled;
        document.body.classList.toggle('bloom-disabled',!enabled);
        if(els.toggle){
            els.toggle.classList.toggle('active',enabled);
            const t=els.toggle.querySelector('.bloom-toggle__text');
            if(t) t.textContent=enabled?'开启':'关闭';
        }
        if(!enabled){clearCanvas(); dissolveParticles.length=0;}
    }
    function toggle(){ setEnabled(!state.enabled); }

    // ── 画布自适应 ──
    function resize(){
        CONFIG.maxDPR = isMobile?1.5:2;
        state.DPR = Math.min(window.devicePixelRatio||1, CONFIG.maxDPR);
        state.W = window.innerWidth; state.H = window.innerHeight;
        canvas.width = state.W*state.DPR; canvas.height = state.H*state.DPR;
        canvas.style.width = state.W+'px'; canvas.style.height = state.H+'px';
        ctx.setTransform(state.DPR,0,0,state.DPR,0,0);
    }

    // ── 帧循环 ──
    function frame(now){
        const dt = Math.min(now-state.lastTime,40); state.lastTime=now;
        state.flowerCount = flowerPool.active.length;
        state.particleCount = trailParticles.length + dissolveParticles.length;
        if(els.flowerCount) els.flowerCount.textContent=state.flowerCount;
        if(els.particleCount) els.particleCount.textContent=state.particleCount;

        ctx.globalAlpha=1; ctx.shadowBlur=0; ctx.shadowColor='transparent';
        ctx.fillStyle='#0a0a0a'; ctx.fillRect(0,0,state.W,state.H);

        if(state.enabled){
            for(let i=flowerPool.active.length-1;i>=0;i--){
                const f=flowerPool.active[i];
                if(!updateFlower(f,dt)) continue;
                drawFlower(ctx,f);
            }
            drawAllParticles(ctx);
        }
        requestAnimationFrame(frame);
    }

    // ── 启动 ──
    function init(){
        if(!cacheElements()){ console.error('BloomEngine: canvas missing'); return; }
        resize();
        let t; window.addEventListener('resize',()=>{clearTimeout(t);t=setTimeout(resize,200);});
        window.addEventListener('pointerdown',onDown,{passive:false});
        window.addEventListener('pointermove',onMove,{passive:false});
        window.addEventListener('pointerup',onUp);
        window.addEventListener('pointercancel',onUp);
        window.addEventListener('wheel',onWheel,{passive:true});
        window.addEventListener('contextmenu',e=>{e.preventDefault();clearCanvas();});
        if(els.toggle) els.toggle.addEventListener('click',toggle);
        setTimeout(()=>{if(els.hint)els.hint.classList.add('hidden');},4000);
        state.lastTime=performance.now();
        requestAnimationFrame(frame);
    }
    /* Copyright © 2026 天使魔方工作室 */
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init);
    else init();

    global.BloomEngine = {
        enable: ()=>setEnabled(true),
        disable: ()=>setEnabled(false),
        toggle,
        clear: clearCanvas,
        getState: ()=>({...state}),
        config: CONFIG
    };
})(window);