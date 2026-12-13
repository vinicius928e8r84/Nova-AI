import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'sem-funcoes-sem-uso'))
from cortes import principal

CORTES = (
    ('II,{onClose:()=>C(!1)}),', 'b.jsx(L2,{is', 42, ''),
    ('e:w,onClose:()=>Q(!1)}),', 'b.jsx(L2,{is', 34, ''),
    ('l}),b.jsx(L2,{isOpen:A,onClose:()=>B(!1)}),', 'b.jsx(n$,{is', 71, ''),
    ('justes:()=>{oG(),vl(!0)}', ',b.jsxs("nav', 18, '})'),
    ('ova Studio",()=>Kl(!0)),', 'abrirFazenda', 107, ''),
    ('ener("backbutton",nl)}},', ');return XG?', 22, '[Al,w,A,al,N,j]'),
    ('turn}if(w){Q(!1);return}', 'if(A){B(!1);', 19, ''),
    ('var nb,bc;const nl=()=>{', 'if(Al){Kl(!1', 40, ''),
    ('Al,setIsStudioVisible:Kl', ',playClick:o', 96, ''),
    (')},[]);F.useEffect(()=>{', '},[]);const[', 267, 'const xG=()=>B(!0);return window.addEventListener("nova-open-ai-upload",xG),()=>{window.removeEventListener("nova-open-ai-upload",xG)}'),
    ('),[w,Q]=Ol.useState(!1),', '[A,B]=Ol.use', 44, ''),
    ('brirStudio}].map(d)})]})', ']}),b.jsxs("', 972, ''),
    ('aa,{size:12})})]}):ec})}', 'class bII ex', 22636, ''),
    ('ess"))}})]});return hG};', 'class bII ex', 92474, ''),
    ('*100}%`}})})]})]})]})]})', ']});return h', 213, ''),
    ('en:b.jsx(bi,{size:12})})', ',b.jsx("button",{type:"button",className:"pilula",onClick:()=>E', 180, ''),
    ('":"Abrir Navegador de Login"})', ']},NI.id)),b', 158, ''),
    ('revLandmarks=G,G}}const ', 'n$=({onClose', 99295, ''),
    ('rppg_trace.blue[G]*c)}}}', 'const n$=({o', 256, ''),
    ('rgba(244,63,94,0.15)"}};', 'const n$=({o', 432, ''),
    (' e$=d$();const Yy=Ka(e$)', ';const n$=({', 49274, ''),
    ('hildren:"vídeo por IA"})', ']})]}),b.jsx', 68, ''),
    ('nirCameraVirtualAtiva}};', 'const uX=({i', 1971, ''),
    ('le:definirEstudioVisivel', '}};const uX=', 178, ''),
    ('studio&&aoAbrirEstudio()', '}},[]);retur', 31, ''),
    ('ioVisivel(valor)},100)})', ';return()=>{', 106, ''),
    ('oVisivel]=F.useState(!1)', ';F.useEffect', 128, ''),
    ('status:R.status,data:r}}', 'return{succe', 1286, ''),
    ('>G("farm:completed",e)},', 'invoke:async', 102, ''),
    ('o:e=>G("open-studio",e),', 'farm:{loadPr', 216, ''),
)


if __name__ == "__main__":
    sys.exit(principal(sys.argv[1:], CORTES))
