# A prova em lote

`node scripts/prova/lote.js <mac|windows> [--pr N]... [--prs a,b,c] [--publicar] [--sem-iphone] [--refazer] [--repo dono/repo] [--senha-iphone arquivo]`

Prova de uma vez todas as PRs abertas, fora de rascunho e para a `main`, cujo head não tem prova válida. A regra de "prova válida" é a do check "Registro da PR" (`faltaDaProva`, de `scripts/regras/registro-da-pr.js`), e quem grava a prova na PR é o `scripts/regras/registrar-na-pr.js prova`, no head exato: se o head mudou durante a rodada, o registro recusa e só aquela PR fica sem prova. Sem `--publicar` a rodada é um ensaio: roda tudo e não grava nada na PR.

Uma plataforma por vez:

- `mac`: roda do lugar onde o comando é chamado, por `ssh fm-mac`, e segura o `lockf -t 3600 /tmp/fm-mac.lock` uma vez para o lote todo. Usa o iPhone 8 Plus pelo `iproxy` 2222 do Mac.
- `windows`: rode no PC, numa sessão de usuário (não pela Sessão 0 do SSH). Usa o iPhone 8 por USB, em `127.0.0.1:2223`, e segura uma trava só, a da VPS: `ssh vps flock -w <espera> /tmp/iphone8-pc.lock`, uma sessão que fica aberta até o fim do lote e é encerrada no fim, também em erro. Os pacotes do iPhone são montados no WSL do PC (Ubuntu, com o Theos em `~/theos-nova`; ver `iphone/retrato/README.md`, seção "Montar no PC"): a main e cada head são clonados e montados lá por `iphone/retrato/montar-pacotes.sh`, os `.deb` vêm para `nova-lote\pacotes-main` e `pacotes-pr-<número>` na pasta temporária do Windows, e a prova do iPhone (guardar, instalar main e head, comparar comandos, respring, devolver) é a mesma do Mac, pelo ssh do Windows na porta 2223. A pasta de trabalho no WSL é `~/nova-lote-wsl`, apagada no começo e no fim da rodada. A trava é só a da VPS: o lote do PC nunca toca em `/tmp/fm-mac.lock`, e o do Mac nunca em `/tmp/iphone8-pc.lock`. A chave do iPhone 8 é `~/.ssh/id_ed25519_iphone8` (com `~/.ssh/known_hosts_iphone8`), só do usuário que roda o lote.

Sem o WSL preparado, ou com `--sem-iphone`, o item do iPhone fica `pulado`: a plataforma sai `INCOMPLETA` e a cobertura `parcial`. Se a montagem dos pacotes (no WSL ou no clone) falha, o item `iPhone: pacotes do head` fica `falhou` com o motivo, a plataforma sai `FALHOU` e os itens do roteiro da PR rodam do mesmo jeito; o mesmo vale para a prova do iPhone que falha no meio.

O pacote da câmera e o do modelo dependem de `mobilesubstrate` (ElleKit): o aparelho precisa tê-lo, senão o `dpkg -i` recusa e o item do iPhone falha com a dependência no motivo. No iPhone 8 do PC está o ElleKit 1.2 (`iphoneos-arm64`, o mesmo do iPhone 8 Plus do Mac), instalado em 01/12/2026 com `apt-get install ellekit=1.2` a partir do repositório oficial `https://ellekit.space` (assinado, conferido pelo apt), sob a trava `/tmp/iphone8-pc.lock`; o `.deb` baixado tem sha256 `e21dc91bdc1be193dc915daecfff45256239b4fe583a36861e662ab1f43906dc`. O lote não instala nem remove o ElleKit. A senha do sudo do iPhone vem do arquivo `~/.config/iphone-sudo` (mac) ou `~/.config/iphone8-sudo` (windows), ou de `--senha-iphone`. Ela viaja só pela entrada do `ssh`, nunca em argumento, e é mascarada em tudo o que o lote grava.

## O roteiro comum

0. Antes de tudo, o lote lê a versão do node da máquina e a grava na nota ("node X"). No Mac, node abaixo do 24 (o do CI) para o lote antes de montar a main; no Windows só se registra.

1. A main e cada head são montados uma vez (`git clone` e um `git worktree` por head; o `node_modules` da main é reaproveitado quando o `package-lock.json` não mudou).
2. O app abre com `NOVA_SMOKE_TEST=1`, pasta de dados, `HOME` e `TMPDIR` temporários. Passa quando a janela carrega e a pasta de dados do dono não muda. Se a abertura da main não carregar ou sair sem menu (a primeira abertura pela sessão SSH do Windows é instável), ela é repetida uma vez, em outra pasta de dados. No Windows, a pasta do dono é a do perfil real do usuário, não a do `APPDATA` do processo, e só a data de mudança dela é lida.
3. A tela principal carrega com o mesmo menu da main.
4. Quando a PR toca `iphone/proxy`, `iphone/idioma`, `iphone/modelo` ou `iphone/camera`, para cada pacote tocado: guarda o pacote instalado (`.deb` remontado do aparelho, em `iphone/` da evidência) e a configuração; instala o pacote da main e depois o do head, rodando os comandos de `pacotes-do-iphone.json` (status, set, check e clear, onde o pacote os tem) e exigindo respostas iguais e o código de saída previsto (0, ou o `saiCom` do comando: o `check` do proxy sai com 5, porque o upstream da prova não existe); faz respring e espera o SpringBoard voltar com outro pid. A ponte da câmera é carregada pelo `mediaserverd`, que o `dpkg -i` e o respring não reiniciam: depois de cada instalação do pacote `camera` (main, head e a devolução do anterior) o lote roda `launchctl kickstart -k system/com.apple.mediaserverd` e espera o `mediaserverd` voltar com outro pid; sem isso, o processo continua com o código da ponte de antes e o lote mede a ponte errada. Depois de cada instalação, o lote confere o número da versão e também os arquivos: o `sha256` de cada arquivo instalado tem de ser o do `.deb` montado, e o item mostra o build (o hash dessa lista) da main e do head, porque os dois costumam ter o mesmo número de versão. O pacote do head fica instalado enquanto rodam os itens do roteiro da PR (passo 5); só depois deles o lote devolve o pacote anterior e confere a versão, os arquivos, a configuração, as chaves autorizadas e o helper de idioma. Se o pacote não estava instalado (iPhone limpo, como o do PC), não há .deb para guardar: só a configuração é guardada, e a volta é remover o pacote (`dpkg -P`) e conferir que o aparelho ficou como antes. Se a restauração falhar, a reserva permanece no iPhone e o lote não volta a mexer no aparelho.
5. Os itens do roteiro da PR (abaixo).

## O bloco versionado: "Roteiro de prova"

Crie `scripts/prova/roteiros/<número-da-PR>.md` no commit da PR. O lote lê o arquivo do head exato; comandos no corpo da PR são ignorados. Revise o head antes de rodar o lote: a lista de programas não isola o código da conta que o executa.

```
## Roteiro de prova

Plataformas: mac, windows

- Cartão do iPhone mostra Abrir controle: `node --test interface/controle-do-celular/iphone/test/botao.test.cjs`
- Tela de câmera abre sem erro: `node --test test/cam-live/harness.test.js`
```

- `Plataformas:` indica onde se pretende rodar (`mac` e `windows`); a execução usa a plataforma passada na linha de comando. A cobertura só é `total` quando todos os itens do Mac, incluindo o iPhone quando aplicável, passam. Com `mac` na lista, o resultado do Windows é registrado e nunca bloqueia, e os itens do iPhone que ele roda continuam só informativos (quem conta é o Mac).
- Exceção, só quando o próprio roteiro diz: uma única linha `Plataformas: windows` (só essa palavra) no arquivo do head exato. Aí não há passo de Mac, o Mac fica como `NÃO SE APLICA` e a cobertura é `total` quando todos os itens passam numa rodada `windows` desse head; item que falha ou é pulado deixa `parcial`; com o WSL preparado, os pacotes do iPhone rodam nessa rodada (decisão 0103). Sem a linha, com `mac` na lista, com palavra desconhecida, com duas linhas `Plataformas:` ou com algum item marcado `[só Mac]`, vale a regra do Mac. Se o head já tem o Windows como `PASSOU` numa prova parcial antiga, rode de novo com `--refazer`.
- Item preso ao modelo do aparelho: comece o nome com `[só Mac]` (por exemplo, a linha do roteiro `- [só Mac] EXIF do 8 Plus: `node --test ...``, com o comando entre crases como nos outros itens). O PC tem outro modelo (iPhone 8) e não roda esse item: ele fica `so-mac` na evidência, a nota diz `só vale no Mac (8 Plus), não rodou no PC`, o roteiro deixa de valer como só de Windows e a cobertura só fecha quando o Mac passa o item. Itens sem a marca valem em qualquer pista.
- Item que sai com 0 mas escreve uma linha começando com `NÃO DEU` (o formato `NÃO DEU | o que | motivo` dos roteiros) **não passa**: vira `falhou`, a cobertura sai `parcial` e a nota lista cada `NÃO DEU` com o motivo. Vale para o Mac e para o Windows.
- Cada item é `- nome: \`comando\``. O comando roda na raiz do head (e na da main, só para a evidência), sem shell, e o programa tem de ser `node`, `npm`, `npx`, `bash` ou `python3`. O item passa quando o comando sai com 0 no head. Se o item cita um arquivo que existe no head e não existe na main (um teste novo da PR), o comando não roda na main e o detalhe diz "main: não se aplica". O ambiente leva `NOVA_LOTE_RAIZ`, `NOVA_LOTE_DADOS` e `NOVA_LOTE_PLATAFORMA`, e o `HOME` é temporário.
- `pymobiledevice3` no Mac (GPS do iPhone, por exemplo o roteiro da #458): como o `HOME` do item é temporário, o app não acha o `~/.local/bin`. O lote procura o programa uma vez, em `NOVA_PYMOBILEDEVICE3` do ambiente do ssh, `~/.nova-prova/bin`, `~/.local/bin`, `/opt/homebrew/bin` e `/usr/local/bin`, e passa o caminho achado em `NOVA_PYMOBILEDEVICE3`. Para instalar: `python3 -m venv ~/.nova-prova && ~/.nova-prova/bin/pip install pymobiledevice3`. Se ele faltar e um item falhar citando o `pymobiledevice3`, a nota traz `NÃO DEU` com esse conserto.
- Sem o arquivo, roda só o comum e a cobertura sai `parcial`. Se o arquivo existir, o bloco deve conter pelo menos um item. PR de fora do repositório (fork) não tem o roteiro executado.

## Na VPS

A VPS é dividida pelos agentes, e a prova não pode tirar a CPU de quem trabalha. Rode cada comando de prova com `nice -n 10 <comando>`, um de cada vez. A janela do CAM LIVE (`app/test/cam-live-janela.test.js`) já roda a bancada e o navegador com nice 10 no Linux, e usa o `chrome-headless-shell` do Playwright quando ele está no cache (`npx playwright install chromium-headless-shell`): com ele a prova passa igual e gasta menos memória e CPU que o Chromium cheio. `CHROME_BIN` continua valendo antes de tudo.

## As variáveis do PC

Na rodada `windows`, antes de montar a main, o lote procura no PC os recursos que os roteiros do Windows precisam e põe o caminho de cada um no ambiente dos itens (na main e no head):

| Variável | Onde o lote procura |
| --- | --- |
| `NOVA_PROVA_CHAVE_IPHONE` | `~/.ssh/id_ed25519_iphone8` |
| `NOVA_PROVA_RECURSOS_EMPACOTADOS` | `~\AppData\Local\Programs\Nova AI\resources`, a pasta do app instalado de quem atualizou; sem a pasta `Nova AI`, `~\AppData\Local\Programs\Encenario\resources`, a da instalação limpa |
| `NOVA_PROVA_FERRAMENTAS_USB` | `ios-tools\bin` dentro dessa pasta; sem ela, o lote monta as quatro ferramentas (`iproxy`, `idevice_id`, `ideviceinfo`, `ideviceinstaller`) dos pacotes oficiais do MSYS2 ucrt64 fixados com sha256 em `scripts/prova/ferramentas-usb-do-msys2.json`, com cache em `~\AppData\Local\nova-prova\ferramentas-usb` |
| `NOVA_PROVA_APK` | `nova-cam-spoofer.apk` dentro dessa pasta |

Uma variável que já está no ambiente do lote vale no lugar do caminho de sempre. Recurso que não existe fica fora do ambiente. Se um item sai com código diferente de 0 e a saída cita a variável que falta, ou termina em `TypeError ... Received undefined` (valor ausente usado como caminho), a nota ganha um `NÃO DEU` por recurso que falta, com o conserto; o item continua `falhou`, como todo item com `NÃO DEU`. Item que passa, ou que falha por outro motivo, não leva esse aviso. Se o lote tentou montar as ferramentas USB pelo MSYS2 e a montagem falhou, o `NÃO DEU` traz o erro dela; quando o próprio item já deu `NÃO DEU` citando `NOVA_PROVA_FERRAMENTAS_USB`, mesmo saindo com 0, a nota ganha outra parte, `NOVA_PROVA_FERRAMENTAS_USB: a montagem pelo MSYS2 falhou`, com esse erro. No Mac o lote não preenche nenhuma delas.

## Lote de PRs: `--prs a,b,c`

Com `--prs` as PRs listadas são provadas juntas, numa rodada só, e não uma por vez:

- O lote sai da `main` num worktree `lote` e mescla (`--no-ff`) o head exato de cada PR, na ordem dada. Antes de mesclar, o `pull/<n>/head` buscado tem de ser o head lido da PR; se mudou, a PR fica fora.
- O roteiro de cada PR é `roteiros/<PR>.md` do head dela; sem ele, vale `roteiros/<issue>.md` da issue que a PR fecha (`Closes`/`Fixes`/`Resolves #N` ou o link da issue no corpo). Sem nenhum dos dois, a PR não entra: a linha dela diz `próximo lote: sem roteiro` e o `Menu sem:` e o `Menu com:` dela não contam.
- PR que conflita com o que já entrou no lote (o merge é abortado), PR em rascunho e PR de fora do repositório ficam fora com o motivo na tabela (`próximo lote: ...`). PR cujo head já tem prova válida é pulada, como no lote normal.
- O commit do lote abre o app uma vez; o item da tela aceita a união das entradas `Menu sem:` (que saem do menu da `main`) e das `Menu com:` (que entram no menu e a `main` não tem) dos roteiros de todas as PRs mescladas. Cada linha lista as entradas separadas por `;`, como o texto do menu aparece na abertura. As entradas de `Menu com:` têm de ser exatamente as que o head mostra além das da `main`, e sem a linha o item continua exigindo menu igual ao da `main`.
- A PR da lista que já tem prova válida no head não roda nem é publicada de novo, mas entra no commit do lote como base, no head exato e na ordem dada (a PR empilhada nela vê o mesmo código); a nota e a composição a citam como "já provada". Se ela conflita, fica fora e a composição diz por quê. Os pacotes do iPhone tocados por qualquer PR do lote são montados desse commit e instalados uma vez; depois rodam os itens de cada roteiro, na ordem do lote, e o iPhone volta ao que era.
- Cada PR recebe a prova no próprio head pelo `registrar-na-pr.js prova`: os itens comuns, o iPhone (só se ela toca um pacote) e os itens do roteiro dela. Item dela que falha deixa só ela `parcial` (BLOQUEADA). A nota diz o commit do lote e quais heads foram mesclados.
- A tabela termina com a linha `Lote <commit>: main ... com #a <head>, ... Fora deste lote: ...`. A evidência da rodada comum fica em `~/Nova-AI-reservas/<data>-lote/lote/` e a de cada PR na pasta dela.
- No `windows` os pacotes do iPhone vêm do WSL, que clona pelo número da PR e não enxerga o commit do lote: lá o item do iPhone de um lote de PRs sai `falhou`. O lote de PRs que toca o iPhone roda no `mac`.

## O que fica registrado

Na PR, a seção "Prova real" leva os resultados de Mac e Windows, a tabela de itens do Mac e o que faltou para o merge. Os detalhes do Windows ficam na evidência local. Para registrar as duas plataformas pelo lote na mesma PR, rode Windows primeiro: a rodada do Mac fecha a cobertura e o lote não seleciona uma PR que já tem prova válida. Uma prova parcial que um revisor escreveu à mão para o mesmo head continua na seção, em citação.

Em `~/Nova-AI-reservas/<data>-lote/<pr>/`, na máquina que rodou o lote: `itens.json`, `itens/NN-nome.main.txt` e `.head.txt`, `tela-main.png`, `tela-head.png`, `nota.md`, `publicacao.txt`, o `corpo-anterior.md` da PR e, no iPhone, o `.deb` anterior de cada pacote.

No fim o lote imprime a tabela `PR | head | mac | windows | o que faltou`. Falha numa PR não para o lote. No Windows, antes de apagar `nova-lote`, o lote encerra com `adb kill-server` só o adb que roda de dentro dessa pasta (o que o app da rodada baixou); se a limpeza do fim falhar mesmo assim, a tabela sai inteira e um `AVISO:` depois dela diz o que apagar à mão.

## Diálogos do sistema

O lote não pode ficar esperando um clique do dono. Duas defesas:

1. **Não provocar o diálogo.**
   - Os roteiros só escutam em `127.0.0.1` (o harness da câmera, `test/cam-live/harness-servidor.js`, também): loopback não aciona o aviso do firewall.
   - Todo Chromium/Electron aberto pelos roteiros de comparação leva `--use-mock-keychain` e perfil temporário, para não pedir acesso ao chaveiro.
   - No Mac, depois de instalar as dependências da cópia temporária, o lote tira a quarentena do Electron (`xattr -dr com.apple.quarantine`), para o Gatekeeper não perguntar.
   - A pasta da rodada é sempre `nova-lote` dentro da pasta temporária (apagada no começo e no fim). O caminho do executável fica fixo, então uma regra de firewall dada uma vez vale para todo lote seguinte.
2. **Se aparecer, avisar e parar na hora.** Durante o lote, `scripts/prova/vigia.js` lista as janelas visíveis a cada 5 s (`scripts/prova/janelas.js`: Mac por `osascript -l JavaScript` com `CGWindowListCopyWindowInfo`, sem captura de tela; Windows por `EnumWindows` no PowerShell). `scripts/prova/dialogo.js` decide o que é diálogo:
   - Mac: janelas de `UserNotificationCenter`, `SecurityAgent`, `CoreServicesUIAgent` e `universalAccessAuthWarn`, e janela do Electron em camada de alerta.
   - Windows: processos `consent` e `smartscreen`, títulos do aviso do firewall, do UAC e do SmartScreen, e caixa `#32770` do Electron (como "A JavaScript error occurred in the main process").

   Ao ver um, o vigia cancela o comando em curso, o lote escreve `DIÁLOGO: <título> <app>` na saída, grava a mesma linha em `~/Nova-AI-reservas/<data>-lote/dialogo-<máquina>/nota.md`, não publica nada, limpa a pasta da rodada, solta a trava e sai com código 1. Se a lista de janelas falhar (por exemplo, sem sessão gráfica), o lote avisa uma vez com `AVISO:` e segue sem o vigia.

### Checklist de permissões para o dono

Só o que não dá para evitar por código. Faça uma vez; o lote não muda nenhuma configuração de segurança.

- **Windows, aviso do firewall ("Deseja permitir que redes públicas e privadas acessem este aplicativo?")**: só aparece se um roteiro ou o app escutar fora de `127.0.0.1` (a ponte da câmera do app escuta em todas as interfaces). Clique em *Permitir acesso* uma vez para `%TEMP%\nova-lote\main\app\node_modules\electron\dist\electron.exe`, ou, num PowerShell de administrador: `New-NetFirewallRule -DisplayName "Nova lote" -Direction Inbound -Program "$env:TEMP\nova-lote\main\app\node_modules\electron\dist\electron.exe" -Action Allow`. Cada head de PR tem o seu `pr-<número>\app\node_modules\electron\dist\electron.exe` quando instala as próprias dependências.
- **Mac, firewall do sistema**: com o firewall ligado, o primeiro `Electron` que escuta fora de `127.0.0.1` pergunta "Deseja permitir que o aplicativo aceite conexões de rede de entrada?". Ajustes do Sistema > Rede > Firewall > Opções > `+` > escolha `/tmp/nova-lote/main/app/node_modules/electron/dist/Electron.app` > *Permitir conexões de entrada*. (O lote apaga e recria a pasta, mas o caminho é o mesmo.)
- **Mac, câmera, microfone, gravação de tela, acessibilidade**: o app aberto pelo lote é o `Electron` da cópia temporária. Se uma PR exercitar um deles, Ajustes do Sistema > Privacidade e Segurança > (Câmera, Microfone, Gravação de Tela e Áudio do Sistema, Acessibilidade) > ligar `Electron`. Sem isso o lote para com `DIÁLOGO: ... UserNotificationCenter` em vez de esgotar o tempo.
- **iPhone, "Confiar neste computador?"**: toque em *Confiar* e digite o código do aparelho uma vez por computador (Mac e PC); depois o aviso não volta, a não ser que o iPhone seja restaurado.
- **Windows, UAC e SmartScreen**: nenhum roteiro precisa de administrador. Se aparecer um, o lote para com `DIÁLOGO: ... consent` ou `... smartscreen`: é sinal de que um roteiro novo pediu elevação, e o conserto é no roteiro.

## Testes

`node --test scripts/prova/test/*.test.js`: usam máquina, `gh` e aparelho de mentira, sem ssh e sem iPhone.
