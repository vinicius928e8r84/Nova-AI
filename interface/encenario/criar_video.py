import pathlib
import sys

RAIZ_ANTES = 'return b.jsxs("div",{className:"fixed inset-0 z-[9999] flex flex-col bg-[#080b12] text-white/90 animate-in fade-in duration-200",children:['
RAIZ_DEPOIS = 'return b.jsxs("div",{className:"encenario palco-video criar-video",children:['
CABECALHO = 'b.jsxs("div",{className:"flex-none p-3 sm:p-4 flex items-center justify-between border-b border-cyan-500/10 bg-[#0a0f18]"'
CONTADORES = 'b.jsxs("div",{className:"hidden md:grid flex-none px-6 py-3 grid-cols-3 gap-4 bg-[#080b12] border-b border-white/5"'
ABAS = 'b.jsxs("div",{className:"flex-none px-2 sm:px-4 py-2 border-b border-white/5 bg-[#0a0f18] flex items-center gap-1.5 overflow-x-auto no-scrollbar"'
AVISO = 'W&&b.jsx("div",{className:`mx-3 sm:mx-6 mt-3 p-3'
CONTEUDO_ANTES = 'b.jsxs("div",{className:"flex-1 flex flex-col lg:flex-row overflow-hidden bg-[#080b12] p-2 sm:p-4 gap-4",children:['
CONTEUDO_DEPOIS = 'b.jsxs("section",{className:"ficha",children:['
CORPO_ANTES = 'className:`flex-1 flex flex-col min-w-0 bg-[#0d121c] border border-white/5 rounded-2xl overflow-hidden shadow-2xl ${e==="library"?"hidden lg:flex":"flex"}`'
CORPO_DEPOIS = 'className:`ficha-corpo${e==="library"?" escondida":""}`'
EXPORTADOS_ANTES = 'className:`w-full lg:w-[380px] flex-none flex-col bg-[#0d121c] border border-white/5 rounded-2xl shadow-2xl overflow-hidden ${e==="library"?"flex":"hidden lg:flex"}`'
EXPORTADOS_DEPOIS = 'className:`ficha-exportados${e==="library"?"":" escondida"}`'
BUSCA_DOS_EXPORTADOS = 'b.jsx("div",{className:"p-3 sm:p-4 border-b border-white/5 flex-shrink-0",children:b.jsxs("div",{className:"relative",children:[b.jsx(WW'
VELOCIDADE_E_TOM = 'b.jsxs("div",{className:"grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/5",children:['
IDADE_DA_VOZ = 'b.jsxs("div",{className:"pt-3 border-t border-white/5 space-y-2",children:[b.jsx("div",{className:"text-[10px] font-bold text-white/50 tracking-widest uppercase",children:"Tom de Idade da Voz"})'
CHAVE_KLING_ANTES = (
    'b.jsxs("div",{className:"pt-2 border-t border-white/5",children:[b.jsxs("div",{className:"flex items-center justify-between mb-1.5",children:['
    'b.jsx("label",{className:"text-[10px] font-bold text-white/50 tracking-widest uppercase",children:"Chave de API Kling AI (Opcional)"})'
)
CHAVE_KLING_DEPOIS = (
    'b.jsxs("details",{className:"mais chave-kling",children:[b.jsxs("summary",{children:['
    'b.jsx("span",{children:"Chave de API Kling AI (Opcional)"})'
)

ABAS_DA_LOMBADA = (
    ('ai_creator', 'Criador de IA'),
    ('kling', 'Foto ➔ Vídeo'),
    ('clipper', 'Recortador Seguro'),
    ('merger', 'Mesclador de Vídeos'),
)
CONTADORES_DOS_EXPORTADOS = (
    ('Arquivos Exportados', 'nI.length'),
    ('Clipes YT Criados', 'Ll'),
    ('Faixas de Áudio Mixadas', 'fl'),
)

TOPO = (
    'b.jsxs("header",{className:"topo",children:['
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>{G(),l()},title:"Voltar ao painel",children:"← Painel"}),'
    'b.jsxs("div",{className:"marca",children:['
    'b.jsx("img",{className:"glifo",src:"marca.svg",alt:""}),'
    'b.jsx("b",{children:"Encenario"})]})]})'
)


def aba_da_lombada(chave, rotulo):
    return (
        f'b.jsx("li",{{children:b.jsxs("button",{{type:"button",className:"linha-fio","aria-pressed":e==="{chave}",'
        f'onClick:()=>{{G(),a("{chave}")}},children:['
        f'b.jsx("span",{{children:"{rotulo}"}}),b.jsx("span",{{className:"seta",children:"→"}})]}})}})'
    )


LOMBADA = (
    'b.jsxs("section",{className:"lombada",children:['
    'b.jsxs("div",{className:"arte arte-quadros",children:[b.jsx("i",{}),b.jsx("i",{}),b.jsx("i",{}),b.jsx("i",{})]}),'
    'b.jsx("p",{className:"olho",children:"01 · Vídeo por IA"}),'
    'b.jsx("h1",{children:"Criar vídeo com IA"}),'
    'b.jsx("p",{className:"faz",children:"Suíte e Estúdio de Vídeo"}),'
    'b.jsx("ul",{className:"linhas abas",children:['
    + ','.join(aba_da_lombada(chave, rotulo) for chave, rotulo in ABAS_DA_LOMBADA)
    + ']})]})'
)

RODAPE = (
    'b.jsxs("footer",{className:"rodape",children:['
    'b.jsxs("button",{type:"button",className:"pilula","aria-pressed":e==="library",'
    'onClick:()=>{G(),a(e==="library"?"ai_creator":"library")},children:["Arquivos exportados ",b.jsx("small",{children:nI.length})]}),'
    'W&&b.jsx("span",{title:W,className:`aviso empurra${W.includes("Error")||W.includes("failed")||W.includes("❌")?" erro":""}`,children:W})]})'
)

DADOS = (
    'b.jsx("dl",{className:"dados",children:['
    + ','.join(
        f'b.jsxs("div",{{children:[b.jsx("dt",{{children:"{rotulo}"}}),b.jsx("dd",{{children:{valor}}})]}})'
        for rotulo, valor in CONTADORES_DOS_EXPORTADOS
    )
    + ']}),'
)


class Falha(ValueError):
    pass


def achar_uma_vez(texto, trecho):
    achados = texto.count(trecho)
    if achados != 1:
        raise Falha(f'esperava 1 vez e achei {achados}: {trecho[:90]}')
    return texto.index(trecho)


ASPAS = '"\'`'
PROFUNDIDADE = {'(': 1, '[': 1, '{': 1, ')': -1, ']': -1, '}': -1}


def fim_do_texto(texto, inicio):
    aspas = texto[inicio]
    posicao = inicio + 1
    while posicao < len(texto) and texto[posicao] != aspas:
        posicao += 2 if texto[posicao] == '\\' else 1
    if posicao >= len(texto):
        raise Falha(f'o texto não fecha: {texto[inicio:inicio + 90]}')
    return posicao + 1


def fim_da_chamada(texto, inicio):
    posicao = texto.index('(', inicio)
    profundidade = 0
    while posicao < len(texto):
        caractere = texto[posicao]
        if caractere in ASPAS:
            posicao = fim_do_texto(texto, posicao)
            continue
        profundidade += PROFUNDIDADE.get(caractere, 0)
        if profundidade == 0:
            return posicao + 1
        posicao += 1
    raise Falha(f'a chamada não fecha: {texto[inicio:inicio + 90]}')


def elemento_inteiro(texto, inicio_literal):
    inicio = achar_uma_vez(texto, inicio_literal)
    return inicio, fim_da_chamada(texto, inicio)


def trocar_elemento(texto, inicio_literal, novo, exigir=()):
    inicio, fim = elemento_inteiro(texto, inicio_literal)
    for trecho in exigir:
        if trecho not in texto[inicio:fim]:
            raise Falha(f'o elemento não é o de hoje: falta {trecho}')
    return texto[:inicio] + novo + texto[fim:]


def tirar_elemento_e_virgula(texto, inicio_literal):
    inicio, fim = elemento_inteiro(texto, inicio_literal)
    if texto[fim] != ',':
        raise Falha(f'esperava vírgula depois de {inicio_literal[:60]}')
    return texto[:inicio] + texto[fim + 1:]


def trocar_uma_vez(texto, antes, depois):
    achar_uma_vez(texto, antes)
    return texto.replace(antes, depois)


def guardar_o_ajuste_fino(texto):
    inicio, fim = elemento_inteiro(texto, VELOCIDADE_E_TOM)
    if not texto.startswith(',' + IDADE_DA_VOZ, fim):
        raise Falha('o tom de idade da voz não vem logo depois da velocidade e do tom')
    _, fim_da_idade = elemento_inteiro(texto, IDADE_DA_VOZ)
    ajuste = (
        'b.jsxs("details",{className:"mais ajuste-fino",children:[b.jsx("summary",{children:"Ajuste fino da voz"}),'
        + texto[inicio:fim_da_idade]
        + ']})'
    )
    return texto[:inicio] + ajuste + texto[fim_da_idade:]


def vestir_criar_video(texto):
    texto = guardar_o_ajuste_fino(texto)
    texto = trocar_uma_vez(texto, CHAVE_KLING_ANTES, CHAVE_KLING_DEPOIS)
    texto = trocar_elemento(texto, CABECALHO, TOPO, ('children:"Criar vídeo com IA"', 'children:"Suíte e Estúdio de Vídeo"'))
    texto = tirar_elemento_e_virgula(texto, CONTADORES)
    texto = trocar_elemento(texto, ABAS, LOMBADA, tuple(f'a("{chave}")' for chave, _ in ABAS_DA_LOMBADA) + ('a("library")',))
    texto = tirar_elemento_e_virgula(texto, AVISO)
    inicio, fim = elemento_inteiro(texto, CONTEUDO_ANTES)
    texto = texto[:fim] + ',' + RODAPE + texto[fim:]
    texto = trocar_uma_vez(texto, CONTEUDO_ANTES, CONTEUDO_DEPOIS)
    texto = trocar_uma_vez(texto, CORPO_ANTES, CORPO_DEPOIS)
    texto = trocar_uma_vez(texto, EXPORTADOS_ANTES, EXPORTADOS_DEPOIS)
    texto = trocar_uma_vez(texto, BUSCA_DOS_EXPORTADOS, DADOS + BUSCA_DOS_EXPORTADOS)
    return trocar_uma_vez(texto, RAIZ_ANTES, RAIZ_DEPOIS)


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: criar_video.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = vestir_criar_video(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
