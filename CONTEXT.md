# Nova-AI

O app desktop que controla celulares, câmeras e navegadores, e as regras que seguram a qualidade do código dele.

## Linguagem

### As regras que seguram a nota

**Teto**:
O máximo que uma medida de um arquivo (bytes, linhas, pontos de saúde do código ou comentários) pode ter depois de uma PR. Para um arquivo novo, é o limite da regra; para um que já passava do limite, é a medida dele na branch-alvo, e por isso o teto só desce.
_Evitar_: linha de base, limite (para o arquivo que já passava)

**Portão dos testes**:
A lista dos grupos de teste que a CI roda. Todo arquivo de teste do repositório está num grupo ou numa lista de fora, com o motivo escrito.
_Evitar_: lista fixa de testes

### O que fica fora do app

**Pacote do iPhone**:
O `.deb` que o Nova instala no aparelho: a câmera, o proxy, o idioma e o modelo.
_Evitar_: tweak, integração

**Retrato do pacote**:
O arquivo JSON que `iphone/retrato/retrato-do-pacote.js` tira de um pacote do iPhone: o controle, a lista de arquivos com modo e conteúdo, e, de cada binário, os símbolos, as bibliotecas ligadas, os textos, os seletores e os direitos. Dois retratos, antes e depois de um corte, dizem o que mudou.
_Evitar_: snapshot, diff do pacote

**Patch da interface**:
O script que reescreve o bundle da tela do app, que não tem código-fonte.
_Evitar_: aplicador, integração

### A mídia que o iPhone recebe

**Injeção**:
O caminho pelo qual o quadro e o som que um app do celular recebe vêm do Mac, pelo pacote instalado no aparelho, e não do hardware dele. A localização aplicada ao aparelho também vem do Mac, mas pelo cabo (`idevicesetlocation`, com a imagem de desenvolvedor), e não pelo pacote. É a função do app e está decidida na [ADR 0107](docs/adr/0107-a-camera-o-som-e-o-gps-do-iphone-sao-injetados-de-proposito.md).
_Evitar_: spoof, falsificação e "mídia falsa" para o que chega ao app. "Localização simulada" e "identidade simulada" continuam sendo os nomes das funções.

**Mídia injetada**:
A foto, o vídeo e o som que um app do iPhone recebe com a injeção ligada. Ela é **coerente com o aparelho** quando traz o formato, os dados e o ritmo que a câmera daquele modelo entrega.
_Evitar_: mídia falsa, mídia fake, conteúdo fabricado
