#!/usr/bin/env python3
import importlib
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

RAIZ = pathlib.Path(__file__).resolve().parent
CONTROLE = RAIZ / 'controle-do-celular'
IPHONE = CONTROLE / 'iphone'
LOCALIZACAO = CONTROLE / 'localizacao-pela-proxy'
SEQUESTRO = RAIZ / 'sequestro-de-camera'
SEM_CANAL = RAIZ / 'sem-canal-de-instalacao'
AVISO_DO_GPS = CONTROLE / 'aviso-do-gps'
SEM_FUNCOES = RAIZ / 'sem-funcoes-sem-uso'
AJUSTES_NA_JANELA_LARGA = RAIZ / 'ajustes-na-janela-larga'
ENCENARIO = RAIZ / 'encenario'


class Falha(Exception):
    pass


class Etapa:
    def __init__(self, nome, depende_de, ancoras, executar):
        self.nome = nome
        self.depende_de = depende_de
        self.ancoras = ancoras
        self.executar = executar


def rodar_script(argumentos, pasta):
    ambiente = {**os.environ, 'PYTHONUTF8': '1', 'PYTHONDONTWRITEBYTECODE': '1'}
    resposta = subprocess.run([sys.executable, *map(str, argumentos)], cwd=pasta, env=ambiente, capture_output=True, text=True, encoding='utf-8')
    if resposta.returncode != 0:
        raise Falha((resposta.stdout + resposta.stderr).strip() or f'{argumentos[0]} saiu com código {resposta.returncode}')


def com_origem_e_saida(script):
    def executar(bundle):
        saida = bundle.with_name('saida-da-etapa.js')
        rodar_script([script, bundle, saida], script.parent)
        shutil.move(saida, bundle)
    return executar


def no_lugar(script, *opcoes):
    def executar(bundle):
        rodar_script([script, bundle, *opcoes], script.parent)
    return executar


def se_ainda_nao_aplicada(script, ancora_de_antes):
    def executar(bundle):
        if ancora_de_antes not in bundle.read_text(encoding='utf-8'):
            no_lugar(script)(bundle)
    return executar


def em_sequencia(*passos):
    def executar(bundle):
        for passo in passos:
            passo(bundle)
    return executar


def sequestro_de_camera(bundle):
    sys.path.insert(0, str(SEQUESTRO))
    try:
        patch_bundle = importlib.import_module('patch_bundle')
        texto = patch_bundle.patchear(bundle.read_text(encoding='utf-8'))
    except ValueError as erro:
        raise Falha(str(erro))
    finally:
        sys.path.remove(str(SEQUESTRO))
    bundle.write_text(texto, encoding='utf-8')


def textos_novos_do_encenario():
    sys.path.insert(0, str(ENCENARIO))
    try:
        return tuple(novo for _, novo in importlib.import_module('textos').TROCAS)
    finally:
        sys.path.remove(str(ENCENARIO))


ETAPAS = (
    Etapa('sequestro-de-camera', (), (
        'UI("starting"),bl("Ligando a injeção da câmera pelo jailbreak...");',
        'UI("stopping"),bl("Desligando a injeção e restaurando a câmera real...");',
        'children:"iPhone USB: câmera nativa pelo jailbreak (OBSGraphBridge)."',
        'Liga a injeção do OBS na câmera nativa do iPhone',
    ), sequestro_de_camera),
    Etapa('controle-do-celular', (), (
        'children:pIsIos?"IPHONES CONECTADOS":"ANDROIDS CONECTADOS"',
        '!pIsIos&&Q==="pair"&&',
        'F.useEffect(()=>{if(!pUserPicked&&e.length>0){',
    ), com_origem_e_saida(CONTROLE / 'aplicar.py')),
    Etapa('localizacao-pela-proxy', ('controle-do-celular',), (
        'pGeoApply=async pPx=>{',
        'pSetProxyMsg("Proxy aplicado no iPhone."),pSetProxyStatus("ok"),await pGeoApply(pV)}',
        'M("idle"),kI("GPS, fuso e idioma restaurados."),VI("idle")}catch(eI){kI(`Error: ${eI.message}`)}}',
    ), com_origem_e_saida(LOCALIZACAO / 'aplicar-geo.py')),
    Etapa('botao-do-iphone', (), (
        'PI=async eI=>{if(SI)try{await SI.invoke("physical-mobile:ios-console-open",eI)}',
        '" Abrir controle"',
    ), no_lugar(IPHONE / 'aplicar-botao-iphone.py')),
    Etapa('tipo-da-proxy', ('controle-do-celular', 'localizacao-pela-proxy'), (
        'pProxyX=(()=>{',
        'pSaveProxy=async()=>{const pV=pProxyX.norm(pProxy);',
        'title:"Tipo da proxy"',
    ), no_lugar(IPHONE / 'aplicar-proxy-tipo.py', '--aplicar')),
    Etapa('idioma-do-aparelho', ('tipo-da-proxy',), (
        'pIdiomas=[',
        'pLangErro=pE=>',
        '[pLangConfirm,pSetLangConfirm]=F.useState(!1)',
    ), no_lugar(IPHONE / 'aplicar-idioma.py', '--aplicar')),
    Etapa('identidade-do-iphone', ('tipo-da-proxy', 'idioma-do-aparelho'), (
        '[pIdPrompt,pSetIdPrompt]=F.useState(!1)',
        'pPaisIdioma=pC=>',
        'children:"Nome do modelo"',
    ), no_lugar(IPHONE / 'aplicar-identidade.py', '--aplicar')),
    Etapa('sem-canal-de-instalacao', (), (
        'HG=F.useRef(0),$G=F.useRef(null)',
        'putImageData($I,0,0)}},[bG]);const zZ=',
        '},[l]);const fe=async()=>{wI(!0),Gl("")',
        'onStatus:e=>G("virtual-cam:status",e),streamChunk:e=>{}',
    ), no_lugar(SEM_CANAL / 'remover.py')),
    Etapa('aviso-do-gps', ('localizacao-pela-proxy',), (
        'pPararComAviso=async()=>{',
        'onClick:pPararComAviso,',
        'longitude:pG.lon,countryCode:pG.countryCode})',
        '+(pA.aviso?` · ⚠ ${pA.aviso}`:"")),VI("success"))',
    ), no_lugar(AVISO_DO_GPS / 'aplicar.py')),
    Etapa('sem-assistente', (), (
        '_key",m),!0}if(e==="lice',
        '"g"));const PF=window.el',
        'ber});const L2=({isOpen:',
        'ull",children:["general","api","license","youtube","about"].map(WI=>b.j',
        '_NT"})]})]})]}),e==="api',
        'egistros"})]}),e==="licens',
    ), em_sequencia(
        se_ainda_nao_aplicada(SEM_FUNCOES / 'mensageria_e_acesso_remoto.py', 'cz=[{name:"send_noti'),
        se_ainda_nao_aplicada(SEM_FUNCOES / 'voz_perfil_e_nova_human.py', '()=>{var Eb;const GI=()='),
        se_ainda_nao_aplicada(SEM_FUNCOES / 'agente_do_pc.py', 'ate-log",e),onActivateMi'),
        se_ainda_nao_aplicada(SEM_FUNCOES / 'estoque_e_perfil_de_loja.py', 'deg); } }"})]})};function S'),
        no_lugar(SEM_FUNCOES / 'assistente.py'),
    )),
    Etapa('sem-baixador-fotos-gravador-e-sinais', ('sem-assistente',), (
        '()=>({success:!0})},farm:{loadPr',
        '!0),G}var jn',
        'l]})},_$=["f',
        'ar"]})]})]})]}),b.jsxs("',
        '"tools");const{i',
        'J(!1);return}if(Al){Kl(!1);r',
    ), no_lugar(SEM_FUNCOES / 'baixador_fotos_gravador_e_sinais.py')),
    Etapa('ajustes-na-janela-larga', ('sem-assistente',), (
        'className:"hidden md:flex py-3 px-4 items-center',
        'children:[b.jsx(ea,{size:15}),"Ajustes"]})',
    ), no_lugar(AJUSTES_NA_JANELA_LARGA / 'aplicar.py')),
    Etapa('abertura-do-encenario', (), (
        'const d=setTimeout(()=>{I&&I()},1600);',
        'window.electronAPI.invoke("get-app-version"))',
        '{id:"abertura",className:"encenario",children:[',
        '{className:"glifo",src:"marca.svg",alt:""}',
        'children:"câmera do iPhone"',
        'children:l&&`versão ${l}`',
    ), no_lugar(ENCENARIO / 'abertura.py')),
    Etapa('encenario-nos-textos', ('controle-do-celular', 'identidade-do-iphone'), textos_novos_do_encenario(), no_lugar(ENCENARIO / 'textos.py')),
    Etapa('painel-do-encenario', ('ajustes-na-janela-larga',), (
        'const PainelDoEncenario=I=>{',
        '{id:"painel",className:"encenario",children:[',
        'b.jsx(PainelDoEncenario,{criarVideo:()=>{oG(),B(!0)}',
        'children:"02 · Câmera do iPhone"',
        'children:"Também no app"',
    ), no_lugar(ENCENARIO / 'painel.py')),
    Etapa('controle-do-celular-no-visual-a', ('controle-do-celular', 'abertura-do-encenario'), (
        '{id:"controle-do-celular",className:"cc-moldura",children:[',
        'className:"pm-drag encenario palco-camera cc-topo"',
        'className:"cc-titulo"',
        'className:"linha-fio","aria-pressed":c==="devices"',
        'className:"cc-dispositivos space-y-6"',
    ), no_lugar(ENCENARIO / 'controle-do-celular.py')),
    Etapa('studio-do-encenario', ('encenario-nos-textos',), (
        'className:"encenario palco-video studio-palco"',
        'className:"studio-estado",children:["Núcleo Pro"," ativo"]',
        'default:janelaDoStudio()',
        'b.jsxs("h1",{children:["Encenario",b.jsx("br",{}),"Studio"]})',
    ), no_lugar(ENCENARIO / 'studio.py')),
    Etapa('fazenda-e-ajustes-do-encenario', ('sem-assistente', 'sem-baixador-fotos-gravador-e-sinais', 'encenario-nos-textos'), (
        ',hG=b.jsxs("div",{className:"encenario palco-aberto tela-da-fazenda",children:[',
        'const pEscFazenda=pE=>{pE.key==="Escape"&&(O?lI(null):l())}',
        'b.jsx("button",{type:"button",className:"pilula",onClick:l,children:"← Painel"})',
        'b.jsxs("footer",{className:"rodape",children:[b.jsx("button",{type:"button",className:"pilula",onClick:ul,children:"Cópia de segurança"})',
        'b.jsxs("div",{className:"encenario palco-aberto solta tela-dos-ajustes",role:"dialog","aria-label":"Ajustes",children:[',
        'const pEscAjustes=pE=>{pE.key==="Escape"&&l()}',
        'b.jsx("button",{type:"button",className:"pilula",onClick:()=>{XG(),l()},title:"Voltar",children:"← Painel"})',
        'b.jsxs("details",{className:"mais",children:[b.jsx("summary",{children:"Setup Guide / Tareeqa"})',
    ), em_sequencia(no_lugar(ENCENARIO / 'fazenda.py'), no_lugar(ENCENARIO / 'ajustes.py'))),
    Etapa('criar-video-do-encenario', ('encenario-nos-textos',), (
        'className:"encenario palco-video criar-video",children:[',
        'onClick:()=>{G(),l()},title:"Voltar ao painel",children:"← Painel"',
        'b.jsx("ul",{className:"linhas abas",children:[',
        'className:`ficha-exportados${e==="library"?"":" escondida"}`',
        'b.jsxs("footer",{className:"rodape",children:[b.jsxs("button",{type:"button",className:"pilula","aria-pressed":e==="library",',
        'b.jsx("dl",{className:"dados",children:[b.jsxs("div",{children:[b.jsx("dt",{children:"Arquivos Exportados"})',
        'b.jsx("summary",{children:"Ajuste fino da voz"})',
        'b.jsxs("details",{className:"mais chave-kling",children:[b.jsxs("summary",{children:[',
    ), no_lugar(ENCENARIO / 'criar_video.py')),
)
POR_NOME = {etapa.nome: etapa for etapa in ETAPAS}


def ancoras_ausentes(etapa, texto):
    return [ancora for ancora in etapa.ancoras if ancora not in texto]


def esta_aplicada(etapa, texto):
    return not ancoras_ausentes(etapa, texto)


def esta_ausente(etapa, texto):
    return len(ancoras_ausentes(etapa, texto)) == len(etapa.ancoras)


def exigir_etapa_inteira(etapa, texto):
    faltam = ancoras_ausentes(etapa, texto)
    if faltam and not esta_ausente(etapa, texto):
        lista = '\n'.join(f'  - {ancora}' for ancora in faltam)
        raise Falha(f'[{etapa.nome}] a etapa está pela metade; âncora(s) não achada(s) no bundle:\n{lista}')


def exigir_dependencias(etapa, texto):
    for nome in etapa.depende_de:
        if not esta_aplicada(POR_NOME[nome], texto):
            raise Falha(f'[{etapa.nome}] depende de [{nome}], que não está aplicada no bundle')


def exigir_que_ninguem_dependa(etapa, texto):
    for outra in ETAPAS:
        if etapa.nome in outra.depende_de and esta_aplicada(outra, texto):
            raise Falha(f'[{etapa.nome}] não está no bundle, mas [{outra.nome}], que depende dela, está: a âncora de [{etapa.nome}] se perdeu')


def processar(etapa, bundle):
    texto = bundle.read_text(encoding='utf-8')
    exigir_etapa_inteira(etapa, texto)
    if esta_aplicada(etapa, texto):
        return 'já aplicada'
    exigir_dependencias(etapa, texto)
    exigir_que_ninguem_dependa(etapa, texto)
    etapa.executar(bundle)
    faltam = ancoras_ausentes(etapa, bundle.read_text(encoding='utf-8'))
    if faltam:
        raise Falha(f'[{etapa.nome}] o script terminou, mas o bundle continua sem: {faltam[0]}')
    return 'aplicada agora'


def conferir_sintaxe(bundle):
    prova = bundle.with_name('prova.mjs')
    shutil.copyfile(bundle, prova)
    resposta = subprocess.run(['node', '--check', str(prova)], capture_output=True, text=True, encoding='utf-8')
    if resposta.returncode != 0:
        raise Falha('o bundle final não passa no node --check:\n' + resposta.stderr[-400:])
    prova.unlink()


def montar(entrada, saida):
    with tempfile.TemporaryDirectory() as pasta:
        bundle = pathlib.Path(pasta) / 'bundle.js'
        shutil.copyfile(entrada, bundle)
        for etapa in ETAPAS:
            print(f'{etapa.nome}: {processar(etapa, bundle)}')
        conferir_sintaxe(bundle)
        shutil.copyfile(bundle, saida)
    print(f'ok: {saida}')


def principal(argumentos):
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    if argumentos == ['--ancoras']:
        print(json.dumps({etapa.nome: list(etapa.ancoras) for etapa in ETAPAS}, ensure_ascii=False))
        return 0
    if len(argumentos) != 2:
        print('uso: aplicar-patches.py <bundle-entrada.js> <bundle-saida.js>\n     aplicar-patches.py --ancoras', file=sys.stderr)
        return 2
    try:
        montar(pathlib.Path(argumentos[0]), pathlib.Path(argumentos[1]))
    except Falha as erro:
        print(f'FALHOU: {erro}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
