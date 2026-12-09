const TELAS = [
  {id:'criar-video', num:'01', nome:'Criar vídeo com IA', palco:'Vídeo por IA', cor:'#ff6a3d',
    faz:['Transforma um roteiro em vídeo com slides animados e narração por voz de IA.',
         'Publica automaticamente no YouTube e no TikTok.'],
    abas:'Criador de IA · Foto ➔ Vídeo · Recortador Seguro · Mesclador de Vídeos'},
  {id:'studio', num:'02', nome:'Studio', palco:'Vídeo por IA', cor:'#ff6a3d',
    faz:['Gerador de vídeo por IA, numa janela própria.','O fluxo é o de hoje; só a moldura muda.'], abas:''},
  {id:'camera-virtual', num:'03', nome:'Câmera Virtual', palco:'Câmera do iPhone', cor:'#8ea2ff',
    faz:['Envia um vídeo e o injeta no lugar da câmera para os apps.','Pode ser escaneado pela câmera do celular.'],
    abas:'Identidade Simulada · Avançado'},
  {id:'cam-live', num:'04', nome:'CAM LIVE', palco:'Câmera do iPhone', cor:'#8ea2ff',
    faz:['Monta a cena em camadas (foto, vídeo, áudio, tela, câmera, cor), mistura o áudio e transmite para o iPhone.','Escolhe computador/celular, resolução e orientação; abre Configurações e Propriedades.'],
    abas:'Cena e camadas · Prévia · Mixer de áudio · Controles · Configurações · Propriedades'},
  {id:'ponte-de-camera', num:'05', nome:'Ponte de Câmera', palco:'Câmera do iPhone', cor:'#8ea2ff',
    faz:['Câmera ao vivo nos dois sentidos: celular ⇄ PC.','Conecta por QR ou IP, com visor ao vivo.'],
    abas:'Celular ➔ PC · PC ➔ Celular'},
  {id:'controle-do-celular', num:'06', nome:'Controle do Celular', palco:'Câmera do iPhone', cor:'#8ea2ff',
    faz:['Controla um celular físico por ADB (iPhone ou Android).','Suíte de hardware: toque, apps, navegador e mais.'],
    abas:'Dispositivos · Controles · Aplicativos · Navegador · Identidade Simulada · Sequestro de Câmera'},
  {id:'fazenda', num:'07', nome:'Fazenda de Navegadores', palco:'Utilitária', cor:'#f3efe8',
    faz:['Automação multi-perfil: abre vários navegadores e executa ações.','Assistir, curtir, inscrever, comentar e compartilhar.'],
    abas:'Controle da Fazenda · Painel de Perfis · Registros ao Vivo'},
  {id:'ajustes', num:'08', nome:'Ajustes', palco:'Utilitária', cor:'#f3efe8',
    faz:['Central de controle: perfil, chaves de API e licença.','É o botão de Ajustes que o painel novo ganha.'],
    abas:'Geral · API · Núcleo Pro · Automação do YouTube · Sobre'},
];
const ANTES = {
  'criar-video':'criar-video','studio':'studio','camera-virtual':'camera-virtual','cam-live':'cam-live',
  'ponte-de-camera':'ponte-de-camera','controle-do-celular':'controle-do-celular','fazenda':'fazenda-de-navegadores','ajustes':'ajustes'
};
let tam='1920x1080';
let nome='';

function montar(){
  const alvo=document.getElementById('telas');
  alvo.innerHTML=TELAS.map(t=>`
    <section class="tela-cartao" style="--acento:${t.cor}">
      <div class="tela-top">
        <span class="tela-indice">${t.num}</span>
        <div>
          <h3>${t.nome}</h3>
          <span class="tela-grupo"><span class="ponto" style="background:${t.cor}"></span>${t.palco}</span>
        </div>
        <span class="espaco"></span>
        <a class="abrir" data-id="${t.id}" href="tela-${t.id}.html" target="_blank" rel="noopener">Abrir protótipo ▸</a>
      </div>
      <div class="tela-corpo">
        <div class="par">
          <figure><span class="selo-ad selo-antes">Antes · hoje</span><img data-antes="${ANTES[t.id]}" alt="${t.nome} — hoje"></figure>
          <figure><span class="selo-ad selo-depois">Depois · refeita</span><img data-depois="${t.id}" alt="${t.nome} — proposta"></figure>
        </div>
        <div class="oque">
          <h4>O que esta tela faz</h4>
          <ul>${t.faz.map(f=>`<li>${f}</li>`).join('')}
            ${t.abas?`<li class="abas-lista"><b>Dentro:</b> ${t.abas}</li>`:''}
          </ul>
        </div>
      </div>
    </section>`).join('');
  trocarTamanho(tam);
}
function trocarTamanho(v){
  tam=v;
  document.querySelectorAll('[data-depois]').forEach(i=>{i.src=`depois/${i.dataset.depois}-${v}.png`;});
  document.querySelectorAll('[data-antes]').forEach(i=>{i.src=`antes/${i.dataset.antes}-${v}.png`;});
  document.querySelectorAll('[data-painel]').forEach(i=>{i.src=`depois/painel-${v}.png`;});
}
function atualizarLinks(){
  const q=nome?('?nome='+encodeURIComponent(nome)):'';
  document.querySelectorAll('.abrir[data-id]').forEach(a=>{a.href=`tela-${a.dataset.id}.html${q}`;});
  document.querySelectorAll('[data-painel-link]').forEach(a=>{a.href=`painel.html${q}`;});
}
document.querySelectorAll('input[name=tam]').forEach(r=>r.addEventListener('change',()=>trocarTamanho(r.value)));
document.getElementById('nome').addEventListener('input',e=>{nome=e.target.value.trim();atualizarLinks();});

function enviar(ev,titulo,chave){
  ev.preventDefault();
  const f=ev.currentTarget;
  const dados=new FormData(f);
  const partes=[];
  for(const v of dados.values()){const t=String(v).trim(); if(t) partes.push(t);}
  const aviso=f.querySelector('.guardado');
  if(!partes.length){aviso.style.color='#ff6a3d';aviso.textContent='Marque uma opção ou escreva algo antes de enviar.';return;}
  const texto=`${titulo} → ${partes.join(' · ')}`;
  mandar(texto,chave,f,aviso,{pergunta:chave,resposta:partes});
}
function enviarMulti(ev,titulo,chave){
  ev.preventDefault();
  const f=ev.currentTarget;
  const telas=[...f.querySelectorAll('input[name=tela]:checked')].map(c=>c.value);
  const extra=f.querySelector('textarea').value.trim();
  const aviso=f.querySelector('.guardado');
  const partes=[];
  if(telas.length) partes.push('Telas: '+telas.join(', ')); else partes.push('Nenhuma tela marcada (todas ok)');
  if(extra) partes.push('Ajuste: '+extra);
  const texto=`${titulo} → ${partes.join(' · ')}`;
  mandar(texto,chave,f,aviso,{pergunta:chave,telas,extra});
}
function mandar(texto,chave,f,aviso,data){
  if(window.lavish&&window.lavish.queuePrompt){
    window.lavish.queuePrompt(texto,{tag:'resposta',text:texto,element:f,queueKey:chave,data});
    aviso.style.color='#6ee7a8';
    aviso.textContent='Guardada. Falta apertar “Send to Agent”, no canto de baixo à direita.';
  }else{
    aviso.style.color='#6ee7a8';
    aviso.textContent='Página aberta fora do Lavish. Use “Copiar todas as respostas” lá embaixo.';
  }
}
function copiarTudo(){
  const out=[];
  document.querySelectorAll('form.pergunta').forEach(f=>{
    const titulo=f.querySelector('h3').textContent.replace(/\s+/g,' ').trim();
    const linhas=[];
    f.querySelectorAll('input:checked').forEach(i=>linhas.push(i.value));
    f.querySelectorAll('input[type=text]').forEach(i=>{if(i.value.trim())linhas.push(i.value.trim());});
    f.querySelectorAll('textarea').forEach(t=>{if(t.value.trim())linhas.push(t.value.trim());});
    if(linhas.length) out.push(titulo+'\n  '+linhas.join('\n  '));
  });
  const txt=out.join('\n\n')||'(nenhuma resposta ainda)';
  const st=document.getElementById('copia-status');
  navigator.clipboard?.writeText(txt).then(()=>{st.textContent='Copiado.';},()=>{st.textContent='Copie manualmente: '+txt;});
}
const ENVIOS={um:enviar,varias:enviarMulti};
document.querySelectorAll('form.pergunta[data-envio]').forEach(f=>f.addEventListener('submit',ev=>ENVIOS[f.dataset.envio](ev,f.dataset.titulo,f.dataset.lavishQuestion)));
document.querySelector('button.copiar').addEventListener('click',copiarTudo);
montar();
