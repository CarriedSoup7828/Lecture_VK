function wave(canvas){
 if(!canvas)return;
 const draw=()=>{
 const box=canvas.getBoundingClientRect(),w=box.width,h=box.height;if(!w||!h)return;
 const d=Math.min(devicePixelRatio||1,2);canvas.width=w*d;canvas.height=h*d;const c=canvas.getContext('2d');c.scale(d,d);const mid=h*.51;
 // Each fine strand follows a slightly different phase through the same amplitude envelope.
 const env=x=>h*(.025+.235*Math.exp(-((x-.37)**2)/.007)+.31*Math.exp(-((x-.70)**2)/.016)+.095*Math.exp(-((x-.98)**2)/.004));
 c.lineWidth=.6;
 for(let k=0;k<104;k++){const t=k/103;
 const grad=c.createLinearGradient(0,0,w,0);grad.addColorStop(0,'rgba(53,88,255,0)');grad.addColorStop(.2,`rgba(64,112,255,${.26+t*.12})`);grad.addColorStop(.62,`rgba(${58+Math.floor(40*t)},${110+Math.floor(48*t)},255,${.38+t*.18})`);grad.addColorStop(1,'rgba(41,92,246,.44)');
 c.strokeStyle=grad;c.beginPath();
 for(let i=0;i<=w+2;i+=1.7){const x=i/w,ang=x*20.5+2.3*Math.sin(x*5.3)+t*4.4;
 const y=mid+env(x)*(Math.sin(ang)*(1-.43*t)+.31*Math.sin(ang*1.48+t*2.7)+.20*Math.sin(x*30+t*4.4))+Math.sin(x*15+t*3)*6;
 if(i===0)c.moveTo(i,y);else c.lineTo(i,y)}
 c.stroke();
 }
 };
 draw();const o=new ResizeObserver(draw);o.observe(canvas);return o;
}
export {wave};
