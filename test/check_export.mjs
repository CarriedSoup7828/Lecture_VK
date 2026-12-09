import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';

// The studio serves native browser modules, with no Node package configuration.
const code = readFileSync(new URL('../studia-konspekt-2411/dist/output.js', import.meta.url));
const {exportLectureSource, exportText} = await import('data:text/javascript;base64,'+code.toString('base64'));

const edited = String.raw`[0:15] Запишем энергию $E=\frac{p^2}{2m}-\frac{e^2}{r}$.

[0:27] Итог: $$E(r)=\frac{\hbar^2}{2mr^2}-\frac{e^2}{r}$$
[[График 30.000]]

[0:45] Вопрос из аудитории: Чему равен радиус?

[0:46] Реплика лектора: Это боровский радиус.

[1:00] Примечание: подписи второго графика неразборчивы.

[1:10] Сомнительная команда $\write18{unexpected}$.`;

const lecture = {title:'Фрагмент лекции',edited,figures:{
  '30.000':{at:'0:30',x_label:'$r$',y_label:'$E$',origin:[0.1,0.65],
    curves:[{label:'$E(r)$',points:[[0.2,0.9],[0.35,0.25],[0.5,0.4],[0.9,0.6]]}]}
}};
const tex = exportLectureSource(lecture);
assert.ok(tex.includes(String.raw`\tm{0:15}Запишем энергию $E=\frac{p^2}{2m}-\frac{e^2}{r}$`));
assert.ok(tex.includes(String.raw`\begin{tikzpicture}`));
assert.ok(tex.includes(String.raw`\begin{keybox}`) && tex.includes(String.raw`\begin{lecturer}`));
assert.ok(tex.includes(String.raw`\textit{Вопрос из аудитории:`));
assert.ok(tex.indexOf(String.raw`\section*{Примечания}`)>tex.indexOf('боровский радиус'));
assert.ok(!tex.includes(String.raw`\write18{unexpected}`));
const structured = exportText({...lecture,sections:[{title:'Энергия',body:edited,qa:[]}]},'lecture','tex');
assert.ok(structured.includes(String.raw`\section*{Энергия}`) && structured.includes(String.raw`\begin{tikzpicture}`));
if (process.argv[2]) writeFileSync(process.argv[2],tex,'utf8');
console.log('OK: formula, timestamp, TikZ, remark, notes, blocked TeX command, both export paths.');
