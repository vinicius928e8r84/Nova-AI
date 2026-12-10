import pathlib
import sys

ANTES_DO_RETORNO_VAZIO = 'if(!I)return null;const kl=U.size>0'
ESC_DA_FAZENDA = (
    'F.useEffect(()=>{if(!I)return;const pEscFazenda=pE=>{pE.key==="Escape"&&(O?lI(null):l())};'
    'return window.addEventListener("keydown",pEscFazenda),()=>window.removeEventListener("keydown",pEscFazenda)},[I,l,O]);'
)
INICIO = ',hG=b.jsxs("div",{className:`flex flex-col w-full h-full bg-[#060C13]/99'
FIM = '};function III({onClose:I})'
SINAL_DA_FAZENDA_ANTIGA = 'children:"Fazenda de Navegadores"}),b.jsx("span",{className:"hidden sm:inline text-[9px]'

NOME_DO_USER_AGENT = 'NI.ua.includes("iPhone")?"iOS Safari":NI.ua.includes("iPad")?"iPad Safari":"Android Chrome"'

TOPO = (
    'b.jsxs("header",{className:"topo",children:['
    'b.jsxs("div",{className:"topo-esquerda",children:['
    'b.jsx("button",{type:"button",className:"pilula",onClick:l,children:"← Painel"}),'
    'b.jsxs("div",{className:"marca",children:[b.jsx("img",{className:"glifo",src:"marca.svg",alt:""}),b.jsx("b",{children:"Encenario"})]})]}),'
    'b.jsx("div",{className:"topo-direita",children:aI&&b.jsxs("span",{className:"estado vivo",children:["Batch ",f,"/",dI]})})]})'
)

LOMBADA = (
    'b.jsxs("section",{className:"lombada",children:['
    'b.jsx("div",{className:"arte arte-glifo"}),'
    'b.jsx("h1",{children:"Fazenda de Navegadores"}),'
    'b.jsx("span",{className:"hidden sm:inline faz",children:"Automação"}),'
    'b.jsx("ul",{className:"abas",children:_$.map(NI=>b.jsx("li",{children:b.jsxs("button",{type:"button",onClick:()=>W(NI),"aria-pressed":a===NI,children:['
    'b.jsxs("span",{children:[{farm:"Controle da fazenda",profiles:"Painel de perfis",logs:"Registros ao Vivo"}[NI],'
    'NI==="logs"&&VI.length>0&&b.jsx("small",{className:"contagem",children:Math.min(VI.length,99)})]}),'
    'b.jsx("span",{className:"seta",children:"→"})]})},NI))})]})'
)

PASSO_DESTINO = (
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"01"}),b.jsxs("div",{children:['
    'b.jsx("h2",{children:"Destino e ação"}),b.jsxs("div",{className:"corpo",children:['
    'b.jsxs("div",{children:[b.jsx("span",{className:"rotulo",children:"URL de Destino"}),'
    'b.jsxs("div",{className:"linha",children:[b.jsx("input",{value:Y,onChange:NI=>s(NI.target.value),placeholder:"https://youtube.com/watch?v=...",className:"campo mono"}),u!=="unknown"&&D$(u)]}),'
    'u!=="unknown"&&b.jsxs("p",{className:"faz nota",children:["✓ ",T$(u)," detected"]})]}),'
    'b.jsxs("div",{children:[b.jsx("span",{className:"rotulo",children:"Ação"}),'
    'b.jsx("div",{className:"pilulas",children:["watch","like","subscribe","comment","share"].map(NI=>b.jsx("button",{type:"button",onClick:()=>r(NI),className:"pilula","aria-pressed":i===NI,'
    'children:({watch:"Assistir",like:"Curtir",subscribe:"Inscrever",comment:"Comentar",share:"Compartilhar"})[NI]},NI))})]}),'
    'i==="comment"&&b.jsxs("div",{children:[b.jsx("span",{className:"rotulo",children:"Texto do Comentário"}),'
    'b.jsx("textarea",{value:w,onChange:NI=>Q(NI.target.value),placeholder:"Vídeo incrível! 🔥",rows:3,className:"campo"})]})]})]})]})'
)

PASSO_RITMO = (
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"02"}),b.jsxs("div",{children:['
    'b.jsx("h2",{children:"Ritmo"}),b.jsx("div",{className:"corpo",children:b.jsx("div",{className:"grade3",children:['
    '{label:"Lote Simultâneo",min:1,max:10,val:g,set:v,suffix:""},'
    '{label:"Intervalo de Lançamento (s)",min:5,max:60,val:E,set:C,suffix:"s"},'
    '{label:"Atraso da Ação (s)",min:10,max:120,val:y,set:J,suffix:"s"}].map(NI=>b.jsxs("div",{children:['
    'b.jsxs("div",{className:"cabeca",children:[b.jsx("span",{className:"rotulo",children:NI.label}),b.jsxs("span",{className:"dado",children:[NI.val,NI.suffix]})]}),'
    'b.jsx("input",{type:"range",min:NI.min,max:NI.max,value:NI.val,"aria-label":NI.label,onChange:ZI=>NI.set(+ZI.target.value)})]},NI.label))})})]})]})'
)

PASSO_PERFIS = (
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"03"}),b.jsxs("div",{children:['
    'b.jsxs("div",{className:"cabeca",children:[b.jsx("h2",{children:"Perfis"}),aI&&b.jsx("span",{className:"estado vivo",children:"● EXECUTANDO"})]}),'
    'b.jsxs("p",{className:"faz",children:[A.length," Profile",A.length!==1?"s":""," · Click to Select"]}),'
    'b.jsxs("div",{className:"corpo",children:['
    'A.map(NI=>b.jsxs("div",{className:"linha perfil",children:['
    'b.jsxs("button",{type:"button",className:"pilula",onClick:()=>Gl(NI.id),"aria-pressed":U.has(NI.id),children:[NI.name," ",b.jsx("small",{children:' + NOME_DO_USER_AGENT + '})]}),'
    'b.jsx(Xr,{status:NI.status}),'
    'b.jsx(Fr,{score:NI.anonymityScore}),'
    'b.jsxs("span",{className:"dado",children:[NI.email||"Nenhum e-mail definido"," · ",NI.battery,"%"]}),'
    'b.jsx("span",{className:"empurra"}),'
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>yl(NI.id),"aria-pressed":NI.status==="browser_open",children:NI.status==="browser_open"?"Navegador Aberto":"Abrir Navegador de Login"}),'
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>lI(NI),title:"Ajustes do Perfil","aria-label":"Ajustes do Perfil",children:b.jsx(ea,{size:12})})]},NI.id)),'
    'b.jsxs("div",{className:"linha",children:['
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>S(new Set(A.map(NI=>NI.id))),children:"Todos"}),'
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>S(new Set),children:"Nenhum"})]})]})]})]})'
)

PASSO_RESUMO = (
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"04"}),b.jsxs("div",{children:['
    'b.jsx("h2",{children:"Resumo da Fila"}),b.jsx("div",{className:"corpo",children:b.jsx("dl",{className:"dados",children:['
    '["Perfis",`${kl} selecionados`],["Lotes",El.toString()],["Tempo estimado",`~${Math.ceil(El*(E*g+y)/60)} min`]]'
    '.map(([NI,ZI])=>b.jsxs("div",{children:[b.jsx("dt",{children:NI}),b.jsx("dd",{children:ZI})]},NI))})})]})]})'
)

ABA_CONTROLE = (
    'a==="farm"&&b.jsxs("div",{className:"aba-corpo",children:['
    'b.jsxs("div",{className:"rolo",children:[' + PASSO_DESTINO + ',' + PASSO_RITMO + ',' + PASSO_PERFIS + ',' + PASSO_RESUMO + ']}),'
    'b.jsx("div",{className:"acoes",children:aI'
    '?b.jsxs("button",{type:"button",className:"acao",onClick:cl,children:[b.jsx("span",{children:"Parar fazenda"}),b.jsx("span",{className:"seta",children:"■"})]})'
    ':b.jsxs("button",{type:"button",className:"acao",onClick:II,children:[b.jsx("span",{children:"Iniciar fazenda"}),b.jsx("span",{className:"seta",children:"→"})]})})]})'
)

CELULA_DA_PROXY = (
    'q===NI.id?b.jsx("input",{type:"text",value:z,onChange:ZI=>P(ZI.target.value),onBlur:()=>wI(NI.id),onKeyDown:ZI=>ZI.key==="Enter"&&wI(NI.id),placeholder:"host:port",autoFocus:!0,className:"campo mono"})'
    ':b.jsx("button",{type:"button",className:"proxy",onClick:()=>{_(NI.id),P(NI.proxy)},children:NI.proxy||"+ Set proxy"})'
)

ABA_PERFIS = (
    'a==="profiles"&&b.jsx("div",{className:"aba-corpo",children:b.jsx("div",{className:"rolo",children:'
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"01"}),b.jsxs("div",{children:['
    'b.jsxs("div",{className:"cabeca",children:[b.jsx("h2",{children:"Painel de perfis"}),b.jsxs("span",{className:"estado",children:[A.length," Perfis"]})]}),'
    'b.jsxs("div",{className:"corpo",children:['
    'b.jsx("div",{className:"pilulas",children:b.jsx("button",{type:"button",className:"pilula",onClick:M,children:"Adicionar perfil"})}),'
    'b.jsx("div",{className:"tabela-rola",children:b.jsxs("table",{className:"tabela",children:['
    'b.jsx("thead",{children:b.jsx("tr",{children:["Perfil","E-mail","User-Agent","Proxy","Anonimato","Bateria","Status","Última Execução",""].map(NI=>b.jsx("th",{children:NI},NI))})}),'
    'b.jsx("tbody",{children:A.map(NI=>b.jsxs("tr",{children:['
    'b.jsx("td",{children:NI.name}),'
    'b.jsx("td",{children:NI.email||"—"}),'
    'b.jsx("td",{children:NI.ua.includes("iPhone")?"📱 iOS Safari":NI.ua.includes("iPad")?"📱 iPad":"📱 Android Chrome"}),'
    'b.jsx("td",{children:' + CELULA_DA_PROXY + '}),'
    'b.jsx("td",{children:b.jsx(Fr,{score:NI.anonymityScore})}),'
    'b.jsx("td",{children:`${NI.battery}%`}),'
    'b.jsx("td",{children:b.jsx(Xr,{status:NI.status})}),'
    'b.jsx("td",{children:NI.lastRun||"—"}),'
    'b.jsx("td",{children:b.jsxs("div",{className:"pilulas miudas",children:['
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>yl(NI.id),title:"Abrir navegador de login","aria-label":"Abrir navegador de login",children:b.jsx(bi,{size:12})}),'
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>lI(NI),title:"Ajustes de impressão digital","aria-label":"Ajustes de impressão digital",children:b.jsx(ea,{size:12})}),'
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>EI(NI.id),title:"Testar proxy (ping)","aria-label":"Testar proxy (ping)",children:b.jsx(YW,{size:12})}),'
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>Bl(NI.id),title:"Excluir","aria-label":"Excluir",children:b.jsx(fd,{size:12})})]})})]},NI.id))})]})}),'
    'b.jsxs("p",{className:"faz",children:["Click ",b.jsx("strong",{children:"Abrir Navegador de Login"})," on any profile to open a real Chrome browser. Log in with your email — the session is automatically saved. Next time Farm runs, it will use that saved session."]})]})]})]})})})'
)

COR_DO_REGISTRO = '{info:"registro-info",success:"registro-ok",error:"registro-erro",warn:"registro-aviso"}[NI.type]'

ABA_REGISTROS = (
    'a==="logs"&&b.jsxs("div",{className:"aba-corpo",children:[b.jsx("div",{className:"rolo",children:'
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"01"}),b.jsxs("div",{children:['
    'b.jsxs("div",{className:"cabeca",children:[b.jsxs("h2",{children:["Farm Terminal · ",VI.length," events"]})]}),'
    'VI.length===0&&b.jsx("p",{className:"faz",children:"Os registros aparecerão aqui quando a fazenda rodar"}),'
    'b.jsxs("div",{className:"corpo",children:['
    'b.jsx("div",{className:"linha",children:b.jsx("button",{type:"button",className:"pilula",onClick:()=>LI([]),children:"Limpar"})}),'
    'b.jsxs("div",{className:"registros",children:[VI.map((NI,ZI)=>b.jsxs("div",{className:`registro ${' + COR_DO_REGISTRO + '}`,children:['
    'b.jsx("span",{className:"quando",children:NI.ts}),b.jsxs("span",{className:"quem",children:["[",NI.profileId,"]"]}),b.jsx("span",{children:NI.msg})]},ZI)),'
    'b.jsx("div",{ref:kI})]})]})]})]})}),'
    'aI&&b.jsxs("div",{className:"progresso",children:['
    'b.jsxs("div",{className:"linha",children:[b.jsxs("span",{className:"dado",children:["Batch ",f,"/",dI]}),b.jsx("span",{className:"empurra"}),b.jsxs("span",{className:"dado",children:[RI,"/",kl," done"]})]}),'
    'b.jsx("div",{className:"barra",children:b.jsx("i",{style:{width:`${RI/Math.max(1,kl)*100}%`}})})]})]})'
)

RODAPE = (
    'b.jsxs("footer",{className:"rodape",children:[b.jsx("button",{type:"button",className:"pilula",onClick:ul,children:"Cópia de segurança"}),'
    'b.jsxs("div",{className:"linha",children:[b.jsxs("div",{className:"pilulas",children:['
    'b.jsxs("button",{type:"button",className:"pilula",onClick:Rl,children:["Restaurar"]})]})]})]})'
)

MODAL_DO_PERFIL = (
    'O&&b.jsx(sy,{profile:O,onClose:()=>lI(null),onSave:async NI=>{c&&(await c.updateProfile(O.id,NI),'
    'B(ZI=>ZI.map(bI=>bI.id===O.id?{...bI,...NI}:bI)),j(`[${O.id}] Profile settings updated successfully`,"success"))}})'
)

CORPO = (
    ',hG=b.jsxs("div",{className:"encenario palco-aberto tela-da-fazenda",children:['
    + TOPO + ',' + RODAPE + ','
    'b.jsxs("main",{className:"cena",children:[' + LOMBADA + ','
    'b.jsxs("section",{className:"ficha",children:[' + ABA_CONTROLE + ',' + ABA_PERFIS + ',' + ABA_REGISTROS + ']})]}),'
    + MODAL_DO_PERFIL + ']});return hG'
)


class Falha(ValueError):
    pass


def exigir_uma_vez(texto, trecho, o_que):
    achados = texto.count(trecho)
    if achados != 1:
        raise Falha(f'esperava 1 {o_que} e achei {achados}: {trecho}')


def trocar_a_fazenda(texto):
    exigir_uma_vez(texto, INICIO, 'início da tela da fazenda')
    exigir_uma_vez(texto, ANTES_DO_RETORNO_VAZIO, 'retorno vazio da fazenda')
    inicio = texto.index(INICIO)
    fim = texto.find(FIM, inicio)
    if fim < 0:
        raise Falha(f'a tela da fazenda não termina em "{FIM}"')
    if texto[inicio:fim].count(SINAL_DA_FAZENDA_ANTIGA) != 1:
        raise Falha(f'a tela da fazenda não é a de hoje: falta {SINAL_DA_FAZENDA_ANTIGA}')
    texto = texto[:inicio] + CORPO + texto[fim:]
    return texto.replace(ANTES_DO_RETORNO_VAZIO, ESC_DA_FAZENDA + ANTES_DO_RETORNO_VAZIO)


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: fazenda.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = trocar_a_fazenda(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
