// 웹사이트 빌드 결과(상위 폴더의 dist)를 앱 안에 넣을 www 폴더로 복사해요.
// 먼저 상위 폴더에서 `npm run build`(vite)를 돌려야 해요.
const fs = require('fs'), path = require('path');
const dist = path.join(__dirname, '..', 'dist'), out = path.join(__dirname, 'www');
if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('../dist/index.html 이 없어요. 상위 폴더에서 npm run build 먼저');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(dist, out, { recursive: true });
// 앱에 필요 없는 것 빼기: AI Studio 작업용 참고 사진(다른 앱·스토어 캡처), 웹 설치용 서비스워커
fs.rmSync(path.join(out, 'assets', 'aistudio'), { recursive: true, force: true });
fs.rmSync(path.join(out, 'sw.js'), { force: true });
// dist/src/assets 는 사진 원본의 중복 사본이에요 (앱은 dist/assets 의 사진을 씀) → 앱 용량 절반으로
fs.rmSync(path.join(out, 'src'), { recursive: true, force: true });
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
// 앱 시작 로딩 화면(검정 배경 + 작은 아이콘 + 5칸 로딩바)을 <body> 바로 뒤에 넣어요. 아이폰 앱에서만 보여요.
if (!/<body[^>]*>/.test(html)) throw new Error('index.html에서 <body>를 찾지 못함');
html = html.replace(/<body[^>]*>/, m => m + '\n' + fs.readFileSync(path.join(__dirname, 'splash-loader.html'), 'utf8'));
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(__dirname, 'splash-logo.png'), path.join(out, 'splash-logo.png'));
console.log('copied web files to native/www');
