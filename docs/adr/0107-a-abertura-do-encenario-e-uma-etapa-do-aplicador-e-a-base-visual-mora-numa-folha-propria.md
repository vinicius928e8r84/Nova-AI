# A abertura do Encenario é uma etapa do aplicador e a base visual mora numa folha própria

A issue 557 troca a tela de carga (CARGA.SISTEMA, frases de carregamento, HOST, PORTA, ID, ícones de redes sociais, sons) pela abertura da direção A do protótipo da 507: a linha, a marca, o nome, os dois pilares e a versão. É a primeira tela da spec 552, depois do nome visível da [0106](0106-o-nome-visivel-e-encenario-e-a-identidade-tecnica-continua-nova.md).

**A abertura é uma etapa do aplicador, não um remendo à mão.** O componente da abertura só existe no bundle minificado. A etapa `abertura-do-encenario` em `interface/aplicar-patches.py` chama `interface/encenario/abertura.py`, que troca o corpo inteiro do componente pelo novo, entre o início `EQ=({onFinished:I})=>{` e o fim `};var Rm={exports:{}}`. O script só aceita o corpo que tem uma vez `children:"CARGA.SISTEMA"`. Assim ele serve tanto ao corpo de hoje quanto ao corpo limpo do histórico, que ainda tem os `<audio>`. Os nomes minificados (`EQ`, `F`, `b`, `I`) valem para o bundle de hoje. Bundle novo é etapa nova.

**O tempo é fixo e curto.** A abertura avisa o fim 1,6 s depois de montar, quando a linha e os pilares já assentaram, sem barra de progresso nem passo aleatório, e não depende de nada responder. A versão vem do processo principal pelo canal `get-app-version` que já existia. Se o canal não responde, falha ou devolve algo que não é texto, a linha da versão fica vazia e a abertura termina do mesmo jeito. Nenhum número de versão fica escrito no bundle.

**A base visual mora em `app/dist/encenario.css`.** O CSS do Tailwind gerado só tem as classes que o bundle de hoje usa, e as telas novas não passam pelo Tailwind. A folha tem os tokens da direção A (fundo, tinta, apagado, fio, brasa, anil) e as peças comuns das telas da 515 (rótulo mono, linha com fio, pílula, faixa da ação principal, arte do palco e "mais"). Tudo fica sob a classe `.encenario` ou sob `#abertura`, para não mexer em tela que ainda não mudou. O `index.html`, que não é minificado, liga a folha e a Bricolage Grotesque do Google Fonts direto, sem etapa. Sem rede, as fontes caem para a do sistema (`system-ui`, `ui-monospace`).

**A marca é um arquivo só: `app/dist/marca.svg`.** Ela tem as duas metades com o vão no meio, brasa à esquerda e anil à direita, até o dono escolher o ícone. Trocar a marca é trocar esse arquivo.

O roteiro de prova `scripts/prova/roteiros/557.md` abre o app inteiro no Electron e mede a abertura com e sem rede. As capturas saem em 1920×1080 e 1280×800.
