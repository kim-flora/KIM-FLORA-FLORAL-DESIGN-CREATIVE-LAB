// Cute built-in stickers, drawn in code (no image files, no third-party artwork).
// Each one is drawn on a 256×256 canvas, then given a white die-cut border and a soft
// shadow so it reads like a real sticker on any video.

export const stickerGroups = [
  ['flowers', 'Hoa & lá'],
  ['cute', 'Dễ thương'],
  ['love', 'Yêu thương & quà'],
  ['food', 'Đồ ngọt'],
  ['labels', 'Nhãn & chữ'],
];

// id → [label, group]
export const stickerList = {
  rose:['Hoa hồng','flowers'], daisy:['Cúc trắng','flowers'], sunflower:['Hướng dương','flowers'], sakura:['Hoa anh đào','flowers'],
  bouquet:['Bó hoa','flowers'], bud:['Nụ hồng','flowers'], lavender:['Oải hương','flowers'], clover:['Cỏ 4 lá','flowers'],
  sprig:['Cành lá','flowers'], pot:['Chậu cây','flowers'], hibiscus:['Hoa dâm bụt','flowers'], lily:['Hoa ly','flowers'],
  cat:['Mèo con','cute'], bunny:['Thỏ con','cute'], bear:['Gấu con','cute'], chick:['Gà con','cute'], frog:['Ếch con','cute'],
  butterfly:['Bướm','cute'], bee:['Ong','cute'], ladybug:['Bọ rùa','cute'], cloudface:['Mây cười','cute'], starface:['Sao cười','cute'],
  moon:['Trăng ngủ','cute'], rainbow:['Cầu vồng','cute'],
  hearts:['Chùm tim','love'], heartface:['Tim cười','love'], bow:['Nơ hồng','love'], gift:['Hộp quà','love'], balloon:['Bóng bay','love'],
  crown:['Vương miện','love'], sparkles:['Lấp lánh','love'], confetti:['Pháo giấy','love'], letter:['Thư tình','love'], music:['Nốt nhạc','love'],
  cupcake:['Cupcake','food'], strawberry:['Dâu tây','food'], cherry:['Quả anh đào','food'], coffee:['Ly cà phê','food'],
  icecream:['Kem ốc quế','food'], donut:['Donut','food'], cake:['Bánh sinh nhật','food'], boba:['Trà sữa','food'],
  wow:['Bong bóng WOW','labels'], new:['Nhãn NEW','labels'], sale:['Nhãn SALE','labels'], hot:['Nhãn HOT','labels'],
  love:['Chữ LOVE','labels'], thanks:['Cảm ơn','labels'], freeship:['Freeship','labels'], arrow:['Mũi tên','labels'],
};

const TAU=Math.PI*2;
// Draw helpers on a context centred at (0,0) in a ±128 box.
function kit(g){
  const P=f=>{ g.beginPath(); f(); };
  const fill=(c)=>{ g.fillStyle=c; g.fill(); };
  const line=(c,w)=>{ g.strokeStyle=c; g.lineWidth=w; g.stroke(); };
  const circle=(x,y,r,c)=>{ P(()=>g.arc(x,y,r,0,TAU)); fill(c); };
  const ell=(x,y,rx,ry,rot,c)=>{ P(()=>g.ellipse(x,y,rx,ry,rot,0,TAU)); fill(c); };
  // Kawaii face: two dot eyes, blush, small smile.
  const face=(x,y,s=1,ink='#3B2A2A')=>{
    circle(x-18*s,y,6*s,ink); circle(x+18*s,y,6*s,ink);
    circle(x-16*s+2*s,y-2*s,2*s,'#fff'); circle(x+20*s,y-2*s,2*s,'#fff');
    ell(x-32*s,y+12*s,9*s,5*s,0,'rgba(255,120,140,.55)'); ell(x+32*s,y+12*s,9*s,5*s,0,'rgba(255,120,140,.55)');
    P(()=>{ g.moveTo(x-7*s,y+10*s); g.quadraticCurveTo(x,y+18*s,x+7*s,y+10*s); }); line(ink,3.5*s);
  };
  const petals=(n,dist,rx,ry,c,rot=0)=>{ for(let i=0;i<n;i++){ g.save(); g.rotate(rot+i*TAU/n); ell(0,-dist,rx,ry,0,c); g.restore(); } };
  const star=(x,y,r1,r2,n,c)=>{ P(()=>{ for(let i=0;i<n*2;i++){ const r=i%2?r2:r1, a=i*Math.PI/n-Math.PI/2; g.lineTo(x+r*Math.cos(a),y+r*Math.sin(a)); } g.closePath(); }); fill(c); };
  const heart=(x,y,s,c)=>{ P(()=>{ g.moveTo(x,y+30*s); g.bezierCurveTo(x-48*s,y,x-28*s,y-40*s,x,y-16*s); g.bezierCurveTo(x+28*s,y-40*s,x+48*s,y,x,y+30*s); }); fill(c); };
  const rrect=(x,y,w,h,r,c)=>{ P(()=>g.roundRect(x,y,w,h,r)); fill(c); };
  const text=(t,x,y,size,c,font='900')=>{ g.font=`${font} ${size}px "Arial Rounded MT Bold", "Arial Black", Arial, sans-serif`; g.textAlign='center'; g.textBaseline='middle'; g.fillStyle=c; g.fillText(t,x,y); };
  return {P,fill,line,circle,ell,face,petals,star,heart,rrect,text};
}

const ART = {
  rose(g,k){ k.ell(-60,72,32,14,-.6,'#5FA86A'); k.ell(60,72,32,14,.6,'#5FA86A');
    // Outer petals, then tighter rings of petals towards a curled centre.
    for(const [n,d,rx,ry,c,rot] of [[6,52,40,46,'#E8475F',0],[5,32,30,34,'#F2667B',.35],[4,16,22,24,'#E8475F',.1]]) k.petals(n,d,rx,ry,c,rot);
    k.circle(0,0,18,'#D93651'); k.P(()=>g.arc(0,0,12,Math.PI*.2,Math.PI*1.6)); k.line('#F7899A',5); k.P(()=>g.arc(4,2,26,Math.PI*1.2,Math.PI*1.95)); k.line('#F7899A',4); },
  daisy(g,k){ k.petals(14,52,15,40,'#FFFFFF'); k.circle(0,0,34,'#FFC93C'); k.circle(-8,-8,10,'#FFE08A'); },
  sunflower(g,k){ k.petals(16,62,16,42,'#FFC21A'); k.petals(16,52,12,30,'#FFB000',.2); k.circle(0,0,44,'#7A4A21'); for(let i=0;i<18;i++){ const a=i*2.4, r=6+i*1.9; k.circle(r*Math.cos(a),r*Math.sin(a),3,'#5A3315'); } },
  sakura(g,k){ for(let i=0;i<5;i++){ g.save(); g.rotate(i*TAU/5); k.P(()=>{ g.moveTo(0,0); g.bezierCurveTo(-46,-40,-34,-100,-8,-96); g.lineTo(0,-82); g.lineTo(8,-96); g.bezierCurveTo(34,-100,46,-40,0,0); }); k.fill('#FFC1D3'); g.restore(); }
    k.circle(0,0,16,'#FF8FB1'); for(let i=0;i<5;i++){ const a=i*TAU/5-Math.PI/2; k.circle(26*Math.cos(a),26*Math.sin(a),4,'#E2557F'); } },
  bouquet(g,k){ k.P(()=>{ g.moveTo(-70,-10); g.lineTo(70,-10); g.lineTo(18,112); g.lineTo(-18,112); g.closePath(); }); k.fill('#F6E3C7');
    k.P(()=>{ g.moveTo(-70,-10); g.lineTo(-18,112); g.lineTo(-40,30); g.closePath(); }); k.fill('#EBCFA5');
    for(const [x,y,c] of [[-42,-40,'#F7A1B5'],[0,-62,'#FF7A93'],[42,-40,'#FFC1D3'],[-20,-18,'#FFE08A'],[24,-14,'#F7A1B5']]){ k.circle(x,y,26,c); k.circle(x,y,9,'#fff7'); }
    k.ell(-66,-60,20,10,-.8,'#7BC47F'); k.ell(66,-60,20,10,.8,'#7BC47F'); k.P(()=>{ g.moveTo(-26,64); g.quadraticCurveTo(0,84,26,64); }); k.line('#E8475F',10); },
  bud(g,k){ k.P(()=>{ g.moveTo(0,10); g.quadraticCurveTo(-10,70,4,118); }); k.line('#4E9A5B',10); k.ell(-30,70,26,11,-.7,'#7BC47F');
    k.P(()=>{ g.moveTo(0,-90); g.bezierCurveTo(-60,-60,-50,20,0,24); g.bezierCurveTo(50,20,60,-60,0,-90); }); k.fill('#F2667B'); k.P(()=>{ g.moveTo(-34,-6); g.quadraticCurveTo(0,30,34,-6); g.lineTo(26,24); g.lineTo(-26,24); g.closePath(); }); k.fill('#5FA86A'); },
  lavender(g,k){ for(const [x,r] of [[-36,-.2],[0,0],[36,.2]]){ g.save(); g.translate(x,0); g.rotate(r); k.P(()=>{ g.moveTo(0,110); g.lineTo(0,-20); }); k.line('#5FA86A',7); for(let i=0;i<7;i++){ k.ell(-8,-30-i*14,8,11,-.4,'#A58BE0'); k.ell(8,-30-i*14,8,11,.4,'#8F72D6'); } g.restore(); } },
  clover(g,k){ for(let i=0;i<4;i++){ g.save(); g.rotate(i*Math.PI/2+Math.PI/4); k.heart(0,-40,1.1,'#6CC070'); g.restore(); } k.P(()=>{ g.moveTo(6,10); g.quadraticCurveTo(30,70,10,112); }); k.line('#4E9A5B',9); },
  sprig(g,k){ k.P(()=>{ g.moveTo(-90,90); g.quadraticCurveTo(0,0,80,-90); }); k.line('#4E9A5B',8); for(let i=0;i<5;i++){ const t=i/5, x=-80+t*150, y=80-t*160; k.ell(x+18,y+8,22,10,-.3,'#7BC47F'); k.ell(x-6,y-14,22,10,-1.4,'#5FA86A'); } },
  pot(g,k){ k.P(()=>{ g.moveTo(-56,20); g.lineTo(56,20); g.lineTo(42,112); g.lineTo(-42,112); g.closePath(); }); k.fill('#E08A5B'); k.rrect(-64,10,128,24,8,'#C9714A');
    k.ell(-28,-30,22,46,-.5,'#6CC070'); k.ell(28,-30,22,46,.5,'#5FA86A'); k.ell(0,-58,20,50,0,'#7BC47F'); k.face(0,66,.8,'#5A2E1A'); },
  hibiscus(g,k){ k.petals(5,50,42,52,'#FF5470'); k.circle(0,0,22,'#C21E45'); k.P(()=>{ g.moveTo(0,0); g.quadraticCurveTo(30,-40,58,-70); }); k.line('#FFD166',6); for(const [x,y] of [[52,-74],[62,-62],[46,-66]]) k.circle(x,y,6,'#FFD166'); },
  lily(g,k){ for(let i=0;i<6;i++){ g.save(); g.rotate(i*TAU/6); k.P(()=>{ g.moveTo(0,0); g.quadraticCurveTo(-30,-50,0,-104); g.quadraticCurveTo(30,-50,0,0); }); k.fill(i%2?'#FFE3EC':'#FFF5F8'); k.P(()=>{ g.moveTo(0,-14); g.lineTo(0,-70); }); k.line('#F7A1B5',4); g.restore(); } k.circle(0,0,10,'#FFC93C'); },
  cat(g,k){ k.P(()=>{ g.moveTo(-80,-20); g.lineTo(-70,-100); g.lineTo(-24,-64); g.closePath(); }); k.fill('#F6C08A'); k.P(()=>{ g.moveTo(80,-20); g.lineTo(70,-100); g.lineTo(24,-64); g.closePath(); }); k.fill('#F6C08A');
    k.ell(0,10,96,82,0,'#F6C08A'); k.P(()=>{ g.moveTo(-64,-78); g.lineTo(-68,-46); g.lineTo(-44,-60); }); k.fill('#F7A1B5'); k.P(()=>{ g.moveTo(64,-78); g.lineTo(68,-46); g.lineTo(44,-60); }); k.fill('#F7A1B5');
    k.face(0,14,1.3); for(const s of [-1,1]) for(const d of [-8,6]){ k.P(()=>{ g.moveTo(s*56,26+d); g.lineTo(s*96,20+d*1.6); }); k.line('#3B2A2A',3); } },
  bunny(g,k){ k.ell(-34,-76,20,56,-.15,'#FFFFFF'); k.ell(34,-76,20,56,.15,'#FFFFFF'); k.ell(-34,-72,9,40,-.15,'#FFC1D3'); k.ell(34,-72,9,40,.15,'#FFC1D3'); k.ell(0,28,90,76,0,'#FFFFFF'); k.face(0,30,1.3); },
  bear(g,k){ k.circle(-64,-56,30,'#B07A52'); k.circle(64,-56,30,'#B07A52'); k.circle(-64,-56,15,'#E8B48A'); k.circle(64,-56,15,'#E8B48A'); k.ell(0,14,96,84,0,'#B07A52'); k.ell(0,40,38,28,0,'#E8B48A'); k.ell(0,28,12,8,0,'#3B2A2A'); k.face(0,4,1.1); },
  chick(g,k){ k.ell(0,20,86,80,0,'#FFE066'); k.P(()=>{ g.moveTo(-10,-60); g.quadraticCurveTo(-4,-96,10,-70); g.quadraticCurveTo(20,-96,22,-62); }); k.fill('#FFD000'); k.P(()=>{ g.moveTo(-14,26); g.lineTo(14,26); g.lineTo(0,42); g.closePath(); }); k.fill('#FF9F1C'); k.face(0,8,1.2); k.ell(-80,40,16,30,.5,'#FFD43B'); k.ell(80,40,16,30,-.5,'#FFD43B'); },
  frog(g,k){ k.circle(-46,-50,32,'#7BD389'); k.circle(46,-50,32,'#7BD389'); k.circle(-46,-50,18,'#fff'); k.circle(46,-50,18,'#fff'); k.circle(-44,-48,9,'#2B2B2B'); k.circle(48,-48,9,'#2B2B2B');
    k.ell(0,26,100,72,0,'#7BD389'); k.P(()=>{ g.moveTo(-36,32); g.quadraticCurveTo(0,62,36,32); }); k.line('#2F6B3A',6); k.ell(-62,40,12,7,0,'rgba(255,120,140,.55)'); k.ell(62,40,12,7,0,'rgba(255,120,140,.55)'); },
  butterfly(g,k){ for(const s of [-1,1]){ k.ell(s*50,-36,48,56,s*.5,'#FF9EC4'); k.ell(s*42,46,34,40,-s*.4,'#B39DFF'); k.circle(s*50,-40,14,'#FFE08A'); k.circle(s*40,46,10,'#fff'); }
    k.ell(0,6,12,70,0,'#5A3E5D'); for(const s of [-1,1]){ k.P(()=>{ g.moveTo(0,-56); g.quadraticCurveTo(s*14,-90,s*28,-100); }); k.line('#5A3E5D',5); k.circle(s*28,-100,7,'#5A3E5D'); } },
  bee(g,k){ k.ell(-28,-52,34,26,-.5,'#D9F0FF'); k.ell(28,-52,34,26,.5,'#D9F0FF'); k.ell(0,16,84,66,0,'#FFD43B'); g.save(); k.P(()=>g.ellipse(0,16,84,66,0,0,TAU)); g.clip(); for(const x of [-30,18,66]) k.rrect(x-12,-60,22,160,0,'#3B2A2A'); g.restore(); k.face(-46,10,.8); k.P(()=>{ g.moveTo(84,16); g.lineTo(104,16); }); k.line('#3B2A2A',8); },
  ladybug(g,k){ k.circle(0,-62,34,'#2B2B2B'); k.circle(0,10,84,'#E63946'); k.P(()=>{ g.moveTo(0,-74); g.lineTo(0,94); }); k.line('#2B2B2B',6); for(const [x,y,r] of [[-40,-14,14],[40,-14,14],[-46,40,12],[46,40,12],[-18,70,10],[18,70,10]]) k.circle(x,y,r,'#2B2B2B');
    k.circle(-12,-66,6,'#fff'); k.circle(12,-66,6,'#fff'); },
  cloudface(g,k){ k.P(()=>{ g.arc(-56,20,44,Math.PI*.5,Math.PI*1.5); g.arc(-12,-26,54,Math.PI,0); g.arc(54,8,46,Math.PI*1.3,Math.PI*.5); g.closePath(); }); k.fill('#FFFFFF'); k.face(0,26,1.1,'#5A6B80'); },
  starface(g,k){ k.star(0,6,112,52,5,'#FFD43B'); k.face(0,16,1.1); },
  moon(g,k){ k.P(()=>{ g.arc(0,0,96,Math.PI*.3,Math.PI*1.7); g.arc(40,-10,76,Math.PI*1.62,Math.PI*.38,true); g.closePath(); }); k.fill('#FFE38A'); k.P(()=>{ g.moveTo(-58,-6); g.quadraticCurveTo(-48,6,-38,-6); }); k.line('#7A5C1E',5); k.ell(-46,22,10,6,0,'rgba(255,120,140,.55)');
    k.text('z',62,-70,40,'#9CC9F0'); k.text('z',84,-96,28,'#9CC9F0'); },
  rainbow(g,k){ const cs=['#FF6B6B','#FFA94D','#FFD43B','#69DB7C','#4DABF7','#9775FA']; cs.forEach((c,i)=>{ k.P(()=>g.arc(0,40,100-i*12,Math.PI,0)); k.line(c,12); }); for(const x of [-84,84]){ k.circle(x-14,44,22,'#fff'); k.circle(x+12,40,26,'#fff'); k.circle(x,24,22,'#fff'); } },
  hearts(g,k){ k.heart(-20,10,2.2,'#FF5C7A'); k.heart(56,-52,1.1,'#FF9EB5'); k.heart(-70,-62,.8,'#FFC1D3'); k.heart(64,62,.7,'#FF7A93'); },
  heartface(g,k){ k.heart(0,0,3.2,'#FF5C7A'); k.face(0,-6,1.1,'#5A1E2A'); },
  bow(g,k){ for(const s of [-1,1]){ k.P(()=>{ g.moveTo(0,0); g.bezierCurveTo(s*40,-90,s*120,-50,s*96,10); g.bezierCurveTo(s*80,50,s*30,30,0,0); }); k.fill('#FF8FB1'); k.P(()=>{ g.moveTo(s*10,10); g.lineTo(s*44,100); g.lineTo(s*24,92); g.lineTo(s*14,108); g.lineTo(s*2,20); }); k.fill('#F76C98'); } k.circle(0,0,24,'#F76C98'); k.circle(-6,-6,8,'#FFC1D3'); },
  gift(g,k){ k.rrect(-84,-20,168,124,12,'#7EC8E3'); k.rrect(-96,-48,192,40,10,'#9ED8EE'); k.rrect(-16,-48,32,152,0,'#FF6B8A');
    for(const s of [-1,1]){ k.P(()=>{ g.moveTo(0,-48); g.bezierCurveTo(s*20,-110,s*80,-100,s*50,-56); g.closePath(); }); k.fill('#FF6B8A'); } k.face(0,46,.9,'#2C5A6E'); },
  balloon(g,k){ k.P(()=>{ g.moveTo(0,62); g.bezierCurveTo(-10,90,10,100,-6,124); }); k.line('#9AA5B1',4); k.ell(0,-30,70,88,0,'#FF6B8A'); k.P(()=>{ g.moveTo(-10,58); g.lineTo(10,58); g.lineTo(0,70); g.closePath(); }); k.fill('#E8475F'); k.ell(-26,-62,14,24,-.4,'rgba(255,255,255,.55)'); },
  crown(g,k){ k.P(()=>{ g.moveTo(-100,60); g.lineTo(-100,-40); g.lineTo(-50,10); g.lineTo(0,-70); g.lineTo(50,10); g.lineTo(100,-40); g.lineTo(100,60); g.closePath(); }); k.fill('#FFD43B'); k.rrect(-100,52,200,28,8,'#FFB703');
    for(const [x,y,c] of [[-100,-46,'#FF6B8A'],[0,-78,'#4DABF7'],[100,-46,'#FF6B8A']]) k.circle(x,y,14,c); for(const x of [-50,0,50]) k.circle(x,66,9,'#fff'); },
  sparkles(g,k){ k.star(-20,10,96,22,4,'#FFE066'); k.star(62,-62,46,11,4,'#FFC1D3'); k.star(66,62,34,8,4,'#9ED8EE'); k.star(-78,-70,26,6,4,'#B39DFF'); },
  confetti(g,k){ const cs=['#FF6B8A','#FFD43B','#4DABF7','#69DB7C','#B39DFF','#FFA94D']; for(let i=0;i<22;i++){ const a=i*2.39, r=18+i*4.2, x=r*Math.cos(a), y=r*Math.sin(a); g.save(); g.translate(x,y); g.rotate(a*1.7); i%3?k.rrect(-10,-5,20,10,3,cs[i%6]):k.circle(0,0,8,cs[i%6]); g.restore(); } },
  letter(g,k){ k.rrect(-104,-66,208,140,14,'#FFF3E6'); k.P(()=>{ g.moveTo(-104,-60); g.lineTo(0,20); g.lineTo(104,-60); }); k.line('#E8C9A8',8); k.heart(0,24,1.3,'#FF5C7A'); },
  music(g,k){ k.P(()=>{ g.moveTo(-40,60); g.lineTo(-40,-70); g.lineTo(60,-96); g.lineTo(60,34); }); k.line('#7C5CBF',14); k.ell(-62,62,30,22,-.3,'#7C5CBF'); k.ell(38,36,30,22,-.3,'#7C5CBF'); k.P(()=>{ g.moveTo(-40,-40); g.lineTo(60,-66); }); k.line('#7C5CBF',14); },
  cupcake(g,k){ k.P(()=>{ g.moveTo(-70,10); g.lineTo(70,10); g.lineTo(48,112); g.lineTo(-48,112); g.closePath(); }); k.fill('#FFB4A2'); for(const x of [-40,-14,14,40]){ k.P(()=>{ g.moveTo(x,16); g.lineTo(x*.8,108); }); k.line('#F28C7A',5); }
    for(const [x,y,r] of [[-50,0,36],[0,-14,46],[50,0,36],[-24,-44,30],[24,-44,30],[0,-70,26]]) k.circle(x,y,r,'#FFE3EC'); k.circle(0,-100,16,'#E63946'); for(const [x,y,c] of [[-30,-20,'#4DABF7'],[20,-40,'#FFD43B'],[34,-6,'#69DB7C'],[-6,-60,'#B39DFF']]) k.rrect(x-6,y-3,12,6,3,c); },
  strawberry(g,k){ k.P(()=>{ g.moveTo(0,110); g.bezierCurveTo(-110,40,-90,-70,0,-56); g.bezierCurveTo(90,-70,110,40,0,110); }); k.fill('#FF4D6D'); k.star(0,-60,56,20,5,'#5FA86A'); for(let i=0;i<14;i++){ const x=((i*37)%140)-70, y=-20+((i*53)%110); if(Math.abs(x)<80-(y>40?(y-40):0)) k.ell(x,y,4,6,0,'#FFE08A'); } k.face(0,24,.9,'#7A1E2E'); },
  cherry(g,k){ k.P(()=>{ g.moveTo(-40,40); g.quadraticCurveTo(-20,-60,30,-96); g.moveTo(50,40); g.quadraticCurveTo(40,-40,30,-96); }); k.line('#5FA86A',8); k.ell(44,-96,30,14,.4,'#7BC47F'); k.circle(-46,62,46,'#E63946'); k.circle(54,62,46,'#D62839'); k.circle(-62,46,10,'rgba(255,255,255,.6)'); k.circle(38,46,10,'rgba(255,255,255,.6)'); },
  coffee(g,k){ k.P(()=>{ g.moveTo(-70,-40); g.lineTo(70,-40); g.lineTo(56,96); g.lineTo(-56,96); g.closePath(); }); k.fill('#FFFFFF'); k.rrect(-78,-58,156,24,10,'#C9A27A'); k.rrect(-62,10,124,46,4,'#A65A42'); k.face(0,30,.8,'#FFFFFF');
    for(const x of [-26,6,36]){ k.P(()=>{ g.moveTo(x,-72); g.quadraticCurveTo(x-14,-90,x,-106); }); k.line('#D0C6BC',6); } },
  icecream(g,k){ k.P(()=>{ g.moveTo(-52,0); g.lineTo(52,0); g.lineTo(0,120); g.closePath(); }); k.fill('#E9B872'); for(const d of [-30,0,30]){ k.P(()=>{ g.moveTo(-40+d,10); g.lineTo(d*.4,90); }); k.line('#C9944E',4); }
    k.circle(-30,-24,38,'#FFC1D3'); k.circle(30,-24,38,'#B5EAD7'); k.circle(0,-66,40,'#FFF1B5'); k.face(0,-60,.8); k.circle(0,-112,12,'#E63946'); },
  donut(g,k){ k.circle(0,0,100,'#E9B872'); k.P(()=>{ g.arc(0,0,92,0,TAU); }); k.fill('#FF8FB1'); k.circle(0,0,34,'#ffffff00'); g.globalCompositeOperation='destination-out'; k.circle(0,0,34,'#000'); g.globalCompositeOperation='source-over';
    const cs=['#FFD43B','#4DABF7','#69DB7C','#fff','#B39DFF']; for(let i=0;i<20;i++){ const a=i*0.93, r=50+(i%3)*14; g.save(); g.translate(r*Math.cos(a),r*Math.sin(a)); g.rotate(a*2); k.rrect(-8,-3,16,6,3,cs[i%5]); g.restore(); } },
  cake(g,k){ k.rrect(-96,10,192,96,14,'#FFE3EC'); k.rrect(-96,10,192,30,14,'#FF8FB1'); for(const x of [-70,-30,10,50]) k.ell(x+10,42,10,14,0,'#FF8FB1'); k.rrect(-110,98,220,16,8,'#C9A27A');
    for(const [x,c] of [[-40,'#4DABF7'],[0,'#FFD43B'],[40,'#69DB7C']]){ k.rrect(x-6,-46,12,58,4,c); k.ell(x,-58,7,12,0,'#FFA94D'); } },
  boba(g,k){ k.P(()=>{ g.moveTo(-62,-50); g.lineTo(62,-50); g.lineTo(48,110); g.lineTo(-48,110); g.closePath(); }); k.fill('#E7C9A9'); k.rrect(-70,-70,140,26,10,'#FFFFFF');
    k.P(()=>{ g.moveTo(20,-60); g.lineTo(44,-124); }); k.line('#FF8FB1',14); for(const [x,y] of [[-26,90],[0,94],[26,88],[-12,72],[14,70]]) k.circle(x,y,10,'#3B2A2A'); k.face(0,14,.9,'#5A3E2A'); },
  wow(g,k){ k.P(()=>{ for(let i=0;i<24;i++){ const r=i%2?78:104, a=i*Math.PI/12; g.lineTo(r*Math.cos(a),r*.82*Math.sin(a)); } g.closePath(); }); k.fill('#FFD43B'); k.text('WOW',0,4,52,'#E8475F'); },
  new(g,k){ k.star(0,0,112,90,14,'#FF5C7A'); k.text('NEW',0,4,56,'#FFFFFF'); },
  sale(g,k){ k.P(()=>{ g.moveTo(-110,-50); g.lineTo(70,-50); g.lineTo(110,0); g.lineTo(70,50); g.lineTo(-110,50); g.closePath(); }); k.fill('#E63946'); k.circle(74,0,10,'#fff'); k.text('SALE',-18,4,54,'#FFFFFF'); },
  hot(g,k){ k.P(()=>{ g.moveTo(0,-110); g.bezierCurveTo(60,-60,96,-10,80,40); g.bezierCurveTo(70,100,-70,100,-80,40); g.bezierCurveTo(-90,-10,-50,-40,-30,-80); g.quadraticCurveTo(-10,-40,0,-110); }); k.fill('#FF7A2F'); k.ell(0,48,48,40,0,'#FFD43B'); k.text('HOT',0,44,42,'#E63946'); },
  love(g,k){ k.heart(0,10,3.4,'#FFC1D3'); k.text('LOVE',0,4,58,'#E8475F'); },
  thanks(g,k){ k.rrect(-118,-46,236,92,46,'#B5EAD7'); k.text('Cảm ơn',0,2,48,'#2F6B5A','800'); k.heart(96,-44,.6,'#FF5C7A'); },
  freeship(g,k){ k.rrect(-120,-40,240,80,16,'#4DABF7'); k.text('FREESHIP',0,2,40,'#FFFFFF'); },
  arrow(g,k){ k.P(()=>{ g.moveTo(-100,30); g.quadraticCurveTo(-20,-90,70,-30); }); k.line('#FF5C7A',16); k.P(()=>{ g.moveTo(96,-6); g.lineTo(40,-6); g.lineTo(84,-70); g.closePath(); }); k.fill('#FF5C7A'); },
};

const cache=new Map();
export function stickerCanvas(id){
  if(cache.has(id)) return cache.get(id);
  const draw=ART[id]; if(!draw) return null;
  const art=document.createElement('canvas'); art.width=art.height=256; const g=art.getContext('2d');
  g.lineJoin=g.lineCap='round'; g.translate(128,128); g.scale(.84,.84); draw(g,kit(g));
  // Die-cut white border: the silhouette stamped in a ring around itself, then a soft shadow.
  const out=document.createElement('canvas'); out.width=out.height=256; const o=out.getContext('2d');
  const sil=document.createElement('canvas'); sil.width=sil.height=256; const s=sil.getContext('2d');
  s.drawImage(art,0,0); s.globalCompositeOperation='source-in'; s.fillStyle='#fff'; s.fillRect(0,0,256,256);
  o.shadowColor='rgba(0,0,0,.22)'; o.shadowBlur=8; o.shadowOffsetY=3;
  const R=7; for(let i=0;i<16;i++){ const a=i*TAU/16; o.drawImage(sil,R*Math.cos(a),R*Math.sin(a)); }
  o.shadowColor='transparent'; o.drawImage(sil,0,0); o.drawImage(art,0,0);
  cache.set(id,out); return out;
}
