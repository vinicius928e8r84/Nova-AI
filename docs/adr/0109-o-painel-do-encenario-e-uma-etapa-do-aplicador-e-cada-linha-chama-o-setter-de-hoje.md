# O painel do Encenario é uma etapa do aplicador e cada linha chama o setter de hoje

A issue 559 troca o painel (Status do Sistema, relógio, selo "TODOS OS RECURSOS DESBLOQUEADOS", a barra de botões de cima e os cartões da suíte) pelo painel em dois palcos da direção A do protótipo da 507. É a segunda tela da spec 552, depois da abertura da [0108](0108-a-abertura-do-encenario-e-uma-etapa-do-aplicador-e-a-base-visual-mora-numa-folha-propria.md).

**O painel é uma etapa do aplicador.** A etapa `painel-do-encenario` em `interface/aplicar-patches.py` chama `interface/encenario/painel.py`. O script troca o trecho do bundle que vai do cabeçalho (`b.jsxs("header",{className:"h-14 flex items-center justify-between px-3 sm:px-8`) até a barra de baixo do celular (`b.jsxs("nav",{className:"md:hidden h-14`), sem incluir a barra. Ele só aceita o trecho que tem uma vez `children:"TODOS OS RECURSOS DESBLOQUEADOS"`. O componente novo, `PainelDoEncenario`, entra antes de `function ZII(){`. Os nomes minificados (`ZII`, `F`, `b`, `ea`, os setters) valem para o bundle de hoje. Bundle novo é etapa nova.

**Cada linha chama o mesmo setter que o botão de hoje chamava.** O componente não conhece os estados da janela principal. Ele recebe uma função por destino, e a chamada, dentro de `ZII`, liga cada uma ao que o botão de hoje fazia: `B` (criar vídeo, tela cheia), `Kl` (Studio), `TI` (Câmera Falsa), `J` (Ponte de Câmera), `C` (Controle do Celular), `Q` (Fazenda, tela cheia) e `vl` (Ajustes). O som do clique (`oG`) e o registro de uso (`iI`) seguem onde estavam. Os modais e a barra de baixo ficam como estão.

**O botão CÂMERA VIRTUAL da coluna de status sai, e o aviso dele fica na linha da Câmera Falsa.** Ele abria o mesmo destino da Câmera Falsa (`TI`). Com a câmera virtual ligada (`Ll`), ele ficava vermelho. A linha da Câmera Falsa mostra "Ligada" no mesmo caso, para o aviso não sumir.

**O Ajustes fica no topo, um por largura.** O de texto aparece de 768 px para cima e o ícone abaixo, como a etapa `ajustes-na-janela-larga` deixou. O componente repete as classes e o texto que são âncoras daquela etapa, e por isso ela segue achando o que deixou.

**O CAM LIVE fica de fora.** O painel não tem linha do CAM LIVE e não chama `window.camLive`. O CAM LIVE injeta o próprio botão ao lado do botão cujo texto é exatamente "Envio com IA". O painel novo não tem esse botão, e o botão do CAM LIVE não aparece até o dono decidir onde ele fica.

**A versão vem do canal `get-app-version`**, como na abertura. Sem resposta de texto, o topo fica sem versão.

A folha é a `app/dist/encenario-painel.css`, sob `#painel`, carregada no `index.html` logo depois da `encenario.css`; ela mora à parte porque a soma com a `encenario.css` passaria do teto de 20000 bytes por arquivo. O título de cada palco é um `p.titulo`, porque a folha do Tailwind põe a Righteous em todo `h1` com `!important`.

O roteiro de prova `scripts/prova/roteiros/559.md` abre o app inteiro na `main` e no head. Em 1920×1080 e 1280×800, ele clica com o mouse em cada linha e no Ajustes e confere que abre a mesma tela, do mesmo jeito.
