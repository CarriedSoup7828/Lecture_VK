function exportText(l,kind,fmt){
 const cleanTitle=l.title||'Лекция',parts=l.sections,md=fmt==='md',tex=fmt==='tex';
 const escapeTex=t=>String(t).replace(/[\\#$%&_{}^~<>]/g,c=>({'\\':'\\textbackslash{}','#':'\\#','$':'\\$','%':'\\%','&':'\\&','_':'\\_','{':'\\{','}':'\\}','^':'\\textasciicircum{}','~':'\\textasciitilde{}','<':'\\textless{}','>':'\\textgreater{}'}[c]));
 const text=t=>tex?escapeTex(t):String(t);
 const heading=t=>tex?'\\section*{'+text(t)+'}':(md?'## ':'')+t;
 const title=(kind==='notes'?'Конспект. ':kind==='qa'?'Вопросы и ответы. ':'')+cleanTitle;
 const body=parts.map(s=>{
 const qas=s.qa.map(p=>((tex?'\\textbf{'+text(p.q)+'}':md?'**'+text(p.q)+'**':text(p.q))+'\n\n'+text(p.a||'Ответ требует уточнения по исходному материалу.'))).join('\n\n');
 return heading(s.title)+'\n\n'+(kind==='notes'?text(s.summary):kind==='qa'?qas:text(s.body));
 }).join('\n\n');
 return tex?'% Компилировать в XeLaTeX или LuaLaTeX\n\\documentclass[12pt,a4paper]{article}\n\\usepackage{fontspec}\n\\setmainfont{CMU Serif}\n\\usepackage[russian]{babel}\n\\usepackage[margin=25mm]{geometry}\n\\begin{document}\n\\title{'+text(title)+'}\n\\author{}\n\\date{}\n\\maketitle\n\n'+body+'\n\\end{document}\n':(md?'# ':'')+title+'\n\n'+body+'\n';
}
function comparison(before,after){
 const tokenize=s=>s.match(/[\p{L}\p{N}]+|\s+|[^\s\p{L}\p{N}]+/gu)||[];
 const a=tokenize(before),b=tokenize(after),esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 let i=0,j=0;const left=[],right=[];function block(dst,tag,t){if(t)dst.push(tag?`<${tag}>${esc(t)}</${tag}>`:esc(t))}
 while(i<a.length&&j<b.length){
 if(a[i]===b[j]){block(left,'',a[i]);block(right,'',b[j]);i++;j++;continue}
 let best=null;const pos=new Map();
 for(let k=i;k<Math.min(a.length,i+70);k++){if(a[k].trim()&&!pos.has(a[k]))pos.set(a[k],k)}
 for(let k=j;k<Math.min(b.length,j+70);k++){const x=pos.get(b[k]);if(x===undefined)continue;const d=x-i+k-j;if(!best||d<best.d)best={x,y:k,d}}
 const ni=best?.x??Math.min(a.length,i+70),nj=best?.y??Math.min(b.length,j+70);
 block(left,'del',a.slice(i,ni).join(''));block(right,'ins',b.slice(j,nj).join(''));i=ni;j=nj;
 }
 block(left,'del',a.slice(i).join(''));block(right,'ins',b.slice(j).join(''));return [left.join(''),right.join('')];
}
export {exportText, comparison};
