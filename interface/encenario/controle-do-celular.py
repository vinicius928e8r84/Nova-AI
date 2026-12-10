#!/usr/bin/env python3
import pathlib
import sys
import typing

COMPONENTE = 'function III({onClose:I}){'
PRIMEIRO_ESTADO = 'const[l,G]=F.useState(!1),[c,d]=F.useState("devices")'
ESC_VOLTA_AO_PAINEL = (
    'F.useEffect(()=>{const pEsc=pK=>{pK.key==="Escape"&&!pK.defaultPrevented&&I()};'
    'return window.addEventListener("keydown",pEsc),()=>window.removeEventListener("keydown",pEsc)},[I]);'
)

LOMBADA = (
    'b.jsxs("div",{className:"encenario palco-camera cc-lombada",children:['
    'b.jsxs("div",{className:"arte arte-lente","aria-hidden":"true",children:[b.jsx("i",{}),b.jsx("i",{}),b.jsx("i",{}),b.jsx("i",{})]}),'
    'b.jsx("p",{className:"olho",children:"02 · Câmera do iPhone"}),'
    'b.jsxs("h1",{className:"cc-titulo",children:["Controle",b.jsx("br",{}),"do Celular"]}),'
    'b.jsx("p",{className:"cc-faz",children:"iPhone e Android na mão: toque, apps, identidade e câmera."}),'
    'b.jsx("span",{className:"rotulo",children:"Plataforma"}),'
    'b.jsxs("div",{className:"pilulas",children:['
)

TOPO = (
    'b.jsxs("div",{className:"pm-drag encenario palco-camera cc-topo",children:['
    'b.jsxs("div",{className:"cc-topo-esquerda",children:['
    'b.jsx("button",{onClick:I,className:"pilula",title:"Voltar ao painel",children:"← Painel"}),'
    'b.jsxs("div",{className:"cc-marca",children:[b.jsx("img",{className:"glifo",src:"marca.svg",alt:""}),b.jsx("b",{children:"Encenario"})]})]}),'
    'b.jsxs("div",{className:"cc-topo-direita",children:['
)

COR_DA_ABA_DE_HOJE = {
    'devices': '"border-j-cyan text-j-cyan bg-j-cyan/5"',
    'controls': '"border-j-cyan text-j-cyan bg-j-cyan/5"',
    'apps': '"border-j-cyan text-j-cyan bg-j-cyan/5"',
    'browser': '"border-j-cyan text-j-cyan bg-j-cyan/5"',
    'spoofer': '"border-purple-400 text-purple-400 bg-purple-400/5"',
    'camspoof': '"border-rose-400 text-rose-400 bg-rose-400/5"',
}
SEM_APARELHO_DE_HOJE = '${pDevices.length===0?"opacity-30 pointer-events-none":""} '
CLASSE_DA_ABA_DE_HOJE = 'className:`flex items-center gap-2 px-5 py-3 text-xs tracking-wider border-b-2 uppercase transition-all '


def troca_da_aba(aba, cor):
    sem_aparelho = '' if aba == 'devices' else SEM_APARELHO_DE_HOJE
    velho = f'{CLASSE_DA_ABA_DE_HOJE}{sem_aparelho}${{c==="{aba}"?{cor}:"border-transparent text-white/40 hover:text-white/80"}}`'
    return velho, f'className:"linha-fio","aria-pressed":c==="{aba}"'


class BotaoDaPlataforma(typing.NamedTuple):
    nome: str
    ativa: str
    cor: str
    sombra: str
    icone: str
    contador: str


IPHONE = BotaoDaPlataforma('iPhone', 'pIsIos', '#fff', 'rgba(255,255,255,0.18)', 'pAppleIcon', 'pIosCount')
ANDROID = BotaoDaPlataforma('Android', '!pIsIos', '#3ddc84', 'rgba(61,220,132,0.22)', 'pAndroidIcon', 'pAndroidCount')


def troca_da_plataforma(botao):
    apagada = 'text-white/40 hover:text-white/70'
    velho = (
        f'className:`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${{{botao.ativa}?"":"{apagada}"}}`,'
        f'style:{botao.ativa}?{{background:"{botao.cor}",color:"#000",boxShadow:"0 0 16px {botao.sombra}"}}:null,'
        f'children:[b.jsx({botao.icone},{{size:12}}),"{botao.nome}",'
        f'b.jsx("span",{{className:`text-[8px] px-1 rounded ${{{botao.ativa}?"bg-black/10 text-black/60":"bg-white/5 text-white/35"}}`,children:{botao.contador}}})]'
    )
    novo = f'className:"pilula","aria-pressed":{botao.ativa},children:[b.jsx({botao.icone},{{size:12}}),"{botao.nome}",b.jsx("small",{{children:{botao.contador}}})]'
    return velho, novo


TROCAS = (
    (COMPONENTE + PRIMEIRO_ESTADO, COMPONENTE + ESC_VOLTA_AO_PAINEL + PRIMEIRO_ESTADO),
    (
        '[dl,Jl]=F.useState({width:900,height:620,x:120,y:60})',
        '[dl,Jl]=F.useState(()=>{const pW=Math.min(1440,window.innerWidth-160),pH=Math.min(920,window.innerHeight-80);'
        'return{width:pW,height:pH,x:Math.round((window.innerWidth-pW)/2),y:Math.round((window.innerHeight-pH)/2)}})',
    ),
    (
        'ec=b.jsxs("div",{className:"flex flex-col w-full h-full bg-[#060C13]/99 backdrop-blur-2xl border border-j-cyan/20 md:rounded-2xl '
        'shadow-[0_0_100px_rgba(0,0,0,0.95),0_0_40px_rgba(0,229,255,0.07)] overflow-hidden",children:[',
        'ec=b.jsxs("div",{id:"controle-do-celular",className:"cc-moldura",children:[',
    ),
    (
        'b.jsxs("div",{className:"pm-drag flex items-center justify-between px-3 md:px-5 h-12 border-b border-white/5 bg-black/40 cursor-move select-none flex-shrink-0",children:['
        'b.jsxs("div",{className:"flex items-center gap-2 md:gap-3",children:['
        'b.jsxs("button",{onClick:I,className:"flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs hover:bg-white/20 active:scale-95 transition-all border border-white/10",'
        'title:"Voltar aos Recursos",children:[b.jsx(CZ,{size:15}),b.jsx("span",{children:"Voltar"})]}),'
        'b.jsx("div",{className:"hidden xs:flex w-6 h-6 bg-j-cyan/20 border border-j-cyan/40 rounded-md items-center justify-center",children:b.jsx(Vd,{size:13,className:"text-j-cyan animate-pulse"})}),'
        'b.jsxs("div",{children:[b.jsx("span",{className:"text-[12px] md:text-[13px] font-extrabold text-white tracking-widest uppercase",children:"Controle do Celular"}),'
        'b.jsx("span",{className:"hidden sm:inline text-[9px] font-extrabold text-j-cyan/80 tracking-[0.2em] uppercase ml-2",children:"Suíte de Hardware"})]})]}),'
        'b.jsxs("div",{className:"flex items-center gap-1.5 md:gap-2",children:[',
        TOPO,
    ),
    (
        'className:"hidden sm:block px-2 py-1 bg-white/5 border border-white/10 text-white/25 rounded-lg text-[9px] font-black uppercase tracking-wider cursor-not-allowed",title:"Exclusivo Android"',
        'className:"pilula cc-desligado",title:"Exclusivo Android"',
    ),
    (
        'className:"hidden sm:block px-2 py-1 bg-white/5 border border-white/10 hover:border-j-cyan/40 text-j-cyan rounded-lg text-[9px] font-black uppercase tracking-wider transition-all",title:"Reiniciar ADB"',
        'className:"pilula",title:"Reiniciar ADB"',
    ),
    (
        'className:"p-1 text-white/50 hover:text-white transition-colors disabled:opacity-50",title:"Atualizar Dispositivos"',
        'className:"cc-icone",title:"Atualizar Dispositivos"',
    ),
    (
        'onClick:()=>G(!0),className:"hidden sm:block p-1 text-white/50 hover:text-white transition-colors",children:b.jsx(Lt,{size:12})',
        'onClick:()=>G(!0),className:"cc-icone",title:"Minimizar",children:b.jsx(Lt,{size:12})',
    ),
    (
        'onClick:I,className:"p-1.5 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 transition-all active:scale-95",children:b.jsx(GG,{size:13})',
        'onClick:I,className:"cc-icone",title:"Fechar",children:b.jsx(GG,{size:13})',
    ),
    (
        'b.jsxs("div",{className:"flex items-center gap-2.5 px-3 md:px-5 py-2 bg-black/40 border-b border-white/5 flex-shrink-0",children:['
        'b.jsx("span",{className:"hidden sm:block text-[8px] font-black text-white/25 uppercase tracking-[0.24em]",children:"Plataforma"}),'
        'b.jsxs("div",{className:"flex p-0.5 rounded-xl bg-black/50 border border-white/10 gap-0.5",children:[',
        LOMBADA,
    ),
    troca_da_plataforma(IPHONE),
    troca_da_plataforma(ANDROID),
    (
        'b.jsx("span",{className:"ml-auto hidden md:block text-[8px] font-black uppercase tracking-[0.18em] text-white/25",children:pIsIos?"USB · Atalhos · Jailbreak":"USB · Wi-Fi · ADB"})',
        'b.jsx("span",{className:"rotulo cc-meios",children:pIsIos?"USB · Atalhos · Jailbreak":"USB · Wi-Fi · ADB"})',
    ),
    (
        'b.jsxs("div",{className:"flex border-b border-white/5 bg-black/20 flex-shrink-0",style:{fontFamily:"\'Righteous\', cursive"},children:[b.jsxs("button",{onClick:()=>d("devices")',
        'b.jsxs("div",{className:"encenario palco-camera cc-abas",children:[b.jsxs("button",{onClick:()=>d("devices")',
    ),
    *(troca_da_aba(aba, cor) for aba, cor in COR_DA_ABA_DE_HOJE.items()),
    (
        'b.jsxs("div",{className:"flex-1 overflow-auto p-6 bg-black/10",children:[pIsIos&&',
        'b.jsxs("div",{className:"cc-ficha",children:[pIsIos&&',
    ),
    (
        'c==="devices"&&b.jsxs("div",{className:"space-y-6",children:[',
        'c==="devices"&&b.jsxs("div",{className:"cc-dispositivos space-y-6",children:[',
    ),
)


class Falha(Exception):
    pass


def trocar(texto, velho, novo):
    antigos, novos = texto.count(velho), texto.count(novo)
    if antigos == 0 and novos == 1:
        return texto
    if antigos != 1 or novos != 0:
        raise Falha(f'esperava 1 ocorrência de {velho[:90]!r} e nenhuma de {novo[:90]!r}, achei {antigos} e {novos}')
    return texto.replace(velho, novo)


def trocar_todas(texto):
    for velho, novo in TROCAS:
        texto = trocar(texto, velho, novo)
    return texto


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: controle-do-celular.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = trocar_todas(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
