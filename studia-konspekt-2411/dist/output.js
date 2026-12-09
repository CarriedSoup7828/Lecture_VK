const escaped = {'\\':'\\textbackslash{}','#':'\\#','$':'\\$','%':'\\%','&':'\\&',
  '_':'\\_','{':'\\{','}':'\\}','^':'\\textasciicircum{}','~':'\\textasciitilde{}',
  '<':'\\textless{}','>':'\\textgreater{}'};
const escapeTex = value => String(value).replace(/[\\#$%&_{}^~<>]/g, char => escaped[char]);

// Only known math commands from the editor are emitted as TeX.
const mathCommands = new Set(('frac dfrac tfrac sqrt binom text mathrm mathbf mathit mathsf mathcal mathbb boldsymbol '+
  'alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho '+
  'sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega '+
  'hbar ell partial nabla infty sum prod int iint iiint oint lim ln log exp sin cos tan cot sinh cosh min max inf sup '+
  'cdot times div pm mp approx sim simeq equiv neq le leq ge geq ll gg to mapsto leftarrow rightarrow leftrightarrow '+
  'uparrow downarrow Rightarrow Leftarrow Leftrightarrow in notin subset subseteq superset supseteq forall exists '+
  'emptyset cup cap ldots cdots ddots vdots overline underline vec hat widehat bar tilde widetilde dot ddot '+
  'left right middle big Big bigl bigr Bigl Bigr quad qquad lvert rvert lVert rVert langle rangle lbrace rbrace '+
  'underbrace overbrace operatorname mod bmod pmod mathop limits nolimits colon angstrom textstyle displaystyle').split(/\s+/));

function safeMath(math) {
  if (!math.trim() || /[%#$]|\^\^|\\$/.test(math)) return false;
  let depth = 0;
  const environments = [];
  const tokens = /\\(begin|end)\{([A-Za-z*]+)\}|\\([A-Za-z]+|[^A-Za-z])|[{}&]/gs;
  for (const [token, side, environment, command] of math.matchAll(tokens)) {
    if (side) {
      if (!/^(aligned|gathered|split|cases|[bBpPvV]?matrix)$/.test(environment)) return false;
      if (side === 'begin') environments.push(environment);
      else if (environments.pop() !== environment) return false;
    } else if (command) {
      if (!mathCommands.has(command) && !'\\,;:! {}%|_#&'.includes(command)) return false;
      if (command === '\\' && !environments.length) return false;
    } else if (token === '{') depth++;
    else if (token === '}' && --depth < 0) return false;
    else if (token === '&' && !environments.length) return false;
  }
  return depth === 0 && !environments.length;
}

function inlineTex(value) {
  const source = String(value);
  const formulas = /(?<!\\)\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$([^$\n]+?)\$(?!\$)/g;
  let output = '', offset = 0;
  for (const match of source.matchAll(formulas)) {
    output += escapeTex(source.slice(offset, match.index));
    const math = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (safeMath(math)) {
      output += match[1] || match[2] ? '\n\\[' + math + '\\]\n' : '$' + math + '$';
    } else output += '\\texttt{' + escapeTex(match[0]) + '}';
    offset = match.index + match[0].length;
  }
  return output + escapeTex(source.slice(offset));
}

const preamble = String.raw`\documentclass[11pt,a4paper]{article}
\usepackage{iftex}
\ifPDFTeX
  \usepackage[T2A]{fontenc}
  \usepackage[utf8]{inputenc}
\else
  \usepackage{fontspec}
  \IfFontExistsTF{CMU Serif}{\setmainfont{CMU Serif}}{%
    \IfFontExistsTF{Times New Roman}{\setmainfont{Times New Roman}}{\setmainfont{DejaVu Serif}}}
\fi
\usepackage[russian]{babel}
\usepackage[a4paper,left=2.3cm,right=3.2cm,top=2.2cm,bottom=2.2cm,marginparwidth=1.6cm,marginparsep=0.4cm]{geometry}
\usepackage{amsmath,amssymb,tikz,marginnote,enumitem,titlesec}
\usetikzlibrary{arrows.meta}
\usepackage[most]{tcolorbox}
\usepackage[hidelinks]{hyperref}
\definecolor{ink}{HTML}{3E7D5A}
\definecolor{inkred}{HTML}{C0392B}
\definecolor{note}{HTML}{6B6B6B}
\titleformat{\section}{\large\bfseries\color{ink!85!black}}{\thesection.}{0.6em}{}
\setlength{\parskip}{2pt}
\setlength{\emergencystretch}{2.5em}
\newcommand{\tm}[1]{\marginnote{\footnotesize\sffamily\color{note}#1}}
\newcommand{\fromBook}[1]{\marginnote{\footnotesize\sffamily\color{inkred!80}по учебнику:\\#1}}
\newtcolorbox{keybox}{enhanced,breakable,colback=ink!5,colframe=ink,boxrule=0.5pt,arc=2pt}
\newtcolorbox{lecturer}{enhanced,breakable,colback=inkred!5,frame hidden,
  borderline west={2pt}{0pt}{inkred!70},fontupper=\small}
`;

const pointOK = p => Array.isArray(p) && p.length===2 &&
  p.every(v => Number.isFinite(v) && v>=0 && v<=1);

function tikz(graph) {
  if (!graph || !pointOK(graph.origin) || !Array.isArray(graph.curves) || !graph.curves.length ||
      graph.curves.length>6 || !graph.curves.every(c => c && Array.isArray(c.points) &&
      c.points.length>=2 && c.points.length<=40 && c.points.every(pointOK))) return '';
  const format = v => v.toFixed(3);
  const [x,y] = graph.origin.map(format);
  const coordinates = pair => '('+pair.map(format).join(',')+')';
  const styles = ['ink','inkred','blue!65!black','violet','black,dashed','gray,densely dotted'];
  const curves = graph.curves.map((c,i) => {
    const label = c.label ? ' node[right,align=left,font=\\small] {'+inlineTex(c.label)+'}' : '';
    return '\\draw[semithick,'+styles[i]+'] '+c.points.map(coordinates).join(' -- ')+label+';';
  });
  return ['\\begin{center}','\\begin{tikzpicture}[x=8cm,y=5cm,>=Stealth]',
    '\\draw[->] (0,'+y+') -- (1.03,'+y+') node[right,align=left,font=\\small] {'+inlineTex(graph.x_label || '')+'};',
    '\\draw[->] ('+x+',0) -- ('+x+',1.03) node[above,align=center,font=\\small] {'+inlineTex(graph.y_label || '')+'};',
    ...curves,'\\end{tikzpicture}',
    '\\par\\small Схема по записи'+(graph.at ? ' ('+escapeTex(graph.at)+')' : ''),
    '\\end{center}'].join('\n');
}

function lectureBody(value, figures, notes) {
  return String(value).trim().split(/\n\s*\n/).map(paragraph => {
    const time = paragraph.match(/^\[((?:ч\.\d+ · )?\d+:[0-5]\d)\]\s*/);
    let text = time ? paragraph.slice(time[0].length) : paragraph;
    const stamp = time ? '\\tm{'+escapeTex(time[1])+'}' : '';
    if (/^Примечание:\s*/i.test(text)) {
      notes.push(stamp+inlineTex(text.replace(/^Примечание:\s*/i,'')));
      return '';
    }
    let box = '';
    if (/^Реплика лектора:\s*/i.test(text)) {
      box = 'lecturer';
      text = text.replace(/^Реплика лектора:\s*/i,'');
    } else if (/^Итог:\s*/i.test(text)) {
      box = 'keybox';
      text = text.replace(/^Итог:\s*/i,'');
    }
    const body = text.split(/^\[\[График (\d+\.\d{3})\]\]\s*$/m);
    let prose = body[0];
    if (/^Вопрос из аудитории:/i.test(prose)) {
      const [question,...response] = prose.split('\n');
      prose = '\\textit{'+inlineTex(question)+'}'+(response.length?'\n'+inlineTex(response.join('\n')):'');
    } else prose = inlineTex(prose);
    if (box) prose = '\\begin{'+box+'}\n'+prose+'\n\\end{'+box+'}';
    let output = stamp + prose;
    for (let i=1;i<body.length;i+=2) {
      const figure = tikz(Object.hasOwn(figures,body[i]) ? figures[body[i]] : null);
      output += '\n'+(figure || escapeTex('[График для сверки]'))+'\n'+inlineTex(body[i+1]);
    }
    return output;
  }).filter(Boolean).join('\n\n');
}

function texDocument(title, body, notes) {
  const appendix = notes.length ? '\n\\section*{Примечания}\n{\\small\\color{note}\n'+notes.join('\n\n')+'\n\\par}\n' : '';
  return '% Компилировать в XeLaTeX\n'+preamble+'\n\\begin{document}\n\\title{'+escapeTex(title)+
    '}\n\\author{}\n\\date{}\n\\maketitle\n\n'+body+'\n'+appendix+'\n\\end{document}\n';
}

function exportLectureSource(lecture) {
  const notes = [];
  const body = lectureBody(lecture.edited||'',lecture.figures||{},notes);
  return texDocument(lecture.title||'Лекция',body,notes);
}

function exportText(l,kind,fmt){
  const name=l.title||'Лекция',md=fmt==='md',tex=fmt==='tex',notes=[];
  const text=tex?inlineTex:String;
  const title=(kind==='notes'?'Конспект. ':kind==='qa'?'Вопросы и ответы. ':'')+name;
  const body=l.sections.map(section=>{
    let content;
    if(kind==='notes') content=text(section.summary);
    else if(kind==='qa') content=section.qa.map(({q,a})=>{
      const question=text(q);
      return (tex?'\\textbf{'+question+'}':md?'**'+question+'**':question)+'\n\n'+
        text(a||'Ответ требует уточнения по исходному материалу.');
    }).join('\n\n');
    else content=tex?lectureBody(section.body,l.figures||{},notes):section.body;
    if(!content.trim())return '';
    const heading=tex?'\\section*{'+escapeTex(section.title)+'}':(md?'## ':'')+section.title;
    return heading+'\n\n'+content;
  }).filter(Boolean).join('\n\n');
  return tex?texDocument(title,body,notes):(md?'# ':'')+title+'\n\n'+body+'\n';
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
export {exportLectureSource, exportText, comparison};
