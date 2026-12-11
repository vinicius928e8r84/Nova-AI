import pathlib
import sys

INICIO = 'n$=({onClose:I,isVisible:l})=>{'
FIM = '};function S$('
SINAL_DO_STUDIO_ANTIGO = 'children:["Núcleo Pro",b.jsx("span",{className:"text-[9px] md:text-[10px] text-j-cyan/50 ml-2 font-mono uppercase tracking-widest",children:"Ativo"})]'
ABERTURA_DO_CORPO = 'var s;'
JANELA_DO_STUDIO = (
    'var s;const janelaDoStudio=()=>({x:Math.round(window.innerWidth*.06),y:Math.round(window.innerHeight*.05),'
    'width:Math.round(window.innerWidth*.88),height:Math.round(window.innerHeight*.9)});'
)
MAXIMIZAR_ANTIGO = (
    'W=()=>{G(),c?(e==null||e.updateSize({width:1200,height:800}),e==null||e.updatePosition({x:50,y:50}),d(!1))'
    ':(e==null||e.updateSize({width:window.innerWidth,height:window.innerHeight}),e==null||e.updatePosition({x:0,y:0}),d(!0))}'
)
MAXIMIZAR = (
    'W=()=>{G();const j=c?janelaDoStudio():{x:0,y:0,width:window.innerWidth,height:window.innerHeight};'
    'e==null||e.updateSize({width:j.width,height:j.height}),e==null||e.updatePosition({x:j.x,y:j.y}),d(!c)}'
)
INICIO_DO_DESENHO = 'const m=typeof window<"u"&&window.innerWidth<768,Y='
VOLTAR = '()=>{G(),I()}'
QUADROS = 'b.jsx("i",{}),b.jsx("i",{}),b.jsx("i",{}),b.jsx("i",{})'
WEBVIEW = (
    'b.jsx("webview",{ref:N,src:"https://gemini.google.com",partition:"persist:nova_global_brain",allowpopups:!0,'
    'preload:`file://${((s=window.electronAPI)==null?void 0:s.stealthPreloadPath)||""}`,'
    'className:"w-full h-full border-none outline-none",style:{display:"flex",width:"100%",height:"100%"}})'
)
NO_CELULAR = (
    'b.jsxs("div",{className:"studio-no-celular",children:['
    f'b.jsxs("div",{{className:"arte arte-quadros mini",children:[{QUADROS}]}}),'
    'b.jsx("h2",{children:"Encenario Studio & Gemini AI"}),'
    'b.jsx("p",{className:"faz",children:"O Motor Neural do Encenario Studio está ativo. Toque abaixo para abrir o Gemini Pro no seu navegador, ou converse diretamente na tela principal do Encenario!"}),'
    'b.jsxs("a",{href:"https://gemini.google.com",target:"_blank",rel:"noreferrer",className:"acao",'
    'children:[b.jsx("span",{children:"Abrir o Studio no Navegador"}),b.jsx(Su,{size:14})]})]})'
)
TOPO = (
    'b.jsxs("header",{className:"draggable-header studio-topo",children:['
    'b.jsxs("div",{className:"studio-lado",children:['
    f'b.jsx("button",{{type:"button",onClick:{VOLTAR},className:"pilula",title:"Voltar ao painel",children:"← Painel"}}),'
    'b.jsxs("div",{className:"studio-marca",children:[b.jsx("img",{className:"glifo",src:"marca.svg",alt:""}),b.jsx("b",{children:"Encenario"})]})]}),'
    'b.jsxs("div",{className:"studio-lado",children:['
    'b.jsxs("span",{className:"studio-estado",children:["Núcleo Pro"," ativo"]}),'
    f'b.jsx("button",{{type:"button",onClick:{VOLTAR},className:"studio-janela so-larga",title:"Minimizar",children:b.jsx($2,{{size:16}})}}),'
    'b.jsx("button",{type:"button",onClick:W,className:"studio-janela so-larga",title:c?"Restaurar":"Maximizar",'
    'children:c?b.jsx(Lt,{size:16}):b.jsx(aa,{size:16})}),'
    f'b.jsx("button",{{type:"button",onClick:{VOLTAR},className:"studio-janela",title:"Fechar",children:b.jsx(GG,{{size:16}})}})]}})]}})'
)
CENA = (
    'b.jsxs("main",{className:"studio-cena",children:['
    'b.jsxs("section",{className:"studio-lombada",children:['
    f'b.jsxs("div",{{className:"arte arte-quadros",children:[{QUADROS}]}}),'
    'b.jsx("p",{className:"olho",children:"01 · Vídeo por IA"}),'
    'b.jsxs("h1",{children:["Encenario",b.jsx("br",{}),"Studio"]}),'
    'b.jsx("p",{className:"faz",children:"Gerador de vídeo por IA numa janela própria."})]}),'
    f'b.jsx("section",{{className:"studio-ficha",children:b.jsx("div",{{className:"studio-visor",children:m?{NO_CELULAR}:{WEBVIEW}}})}})]}})'
)
DESENHO = (
    f'{INICIO_DO_DESENHO}b.jsxs("div",{{className:"encenario palco-video studio-palco",children:[{TOPO},{CENA},'
    'b.jsx("footer",{className:"studio-rodape"})]});'
    'return m?b.jsx("div",{className:"fixed inset-0 z-[1000] studio-moldura",children:Y})'
    ':b.jsx(Ue,{ref:u=>a(u),default:janelaDoStudio(),minWidth:800,minHeight:600,bounds:"window",'
    'dragHandleClassName:"draggable-header",style:{display:l?"flex":"none",zIndex:1e3,'
    'transition:"width 0.3s, height 0.3s, transform 0.3s"},disableDragging:c,className:"studio-moldura",children:Y})'
)


class Falha(ValueError):
    pass


def limites_do_corpo(texto):
    achados = texto.count(INICIO)
    if achados != 1:
        raise Falha(f'esperava 1 componente do Studio e achei {achados}: {INICIO}')
    inicio = texto.index(INICIO) + len(INICIO)
    fim = texto.find(FIM, inicio)
    if fim < 0:
        raise Falha(f'o componente do Studio não termina em "{FIM}"')
    return inicio, fim


def trocar_uma_vez(corpo, antigo, novo):
    achados = corpo.count(antigo)
    if achados != 1:
        raise Falha(f'esperava 1 trecho do Studio de hoje e achei {achados}: {antigo[:60]}')
    return corpo.replace(antigo, novo)


def corpo_novo(corpo):
    if corpo.count(SINAL_DO_STUDIO_ANTIGO) != 1:
        raise Falha(f'o corpo do Studio não é o de hoje: falta {SINAL_DO_STUDIO_ANTIGO[:60]}')
    if not corpo.startswith(ABERTURA_DO_CORPO):
        raise Falha(f'o corpo do Studio não começa com "{ABERTURA_DO_CORPO}"')
    corpo = JANELA_DO_STUDIO + corpo[len(ABERTURA_DO_CORPO):]
    corpo = trocar_uma_vez(corpo, MAXIMIZAR_ANTIGO, MAXIMIZAR)
    if corpo.count(INICIO_DO_DESENHO) != 1:
        raise Falha(f'esperava 1 início do desenho do Studio: {INICIO_DO_DESENHO}')
    return corpo[:corpo.index(INICIO_DO_DESENHO)] + DESENHO


def trocar_o_studio(texto):
    inicio, fim = limites_do_corpo(texto)
    return texto[:inicio] + corpo_novo(texto[inicio:fim]) + texto[fim:]


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: studio.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = trocar_o_studio(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
