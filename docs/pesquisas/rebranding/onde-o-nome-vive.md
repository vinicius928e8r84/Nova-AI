# Onde o nome e a marca vivem no app, e o custo de trocar

Pesquisa do ticket [Pesquisa: onde o nome e a marca vivem no app e o custo de trocar](https://github.com/vinicius928e8r84/Nova-AI/issues/509), do mapa [Mini rebranding](https://github.com/vinicius928e8r84/Nova-AI/issues/506).

**Base lida:** o head da PR #504 (saída do assistente), commit `dea3c13`, porque o mapa manda partir dela. A `main` (`60f7564`) tem os mesmos pontos técnicos (`name`, `appId`, `productName`, atualizador). O que muda é que ela ainda tem o assistente: o bundle tem 348 ocorrências de "nova" em vez de 151, e os avisos de permissão do macOS falam em "comandos de voz". Os links de código apontam para `dea3c13`.

## Resposta curta

O nome aparece em três camadas com custos muito diferentes:

1. **Identidade técnica, que não aparece para o usuário e não deve mudar:** o `name` do `package.json` (`nova_dsktp`, que dá o nome da pasta de dados), o `appId` (`local.nova.ai` no Windows, `local.nova.ai.mac` no Mac), o assunto da assinatura das atualizações do Mac, as chaves de `localStorage`, os eventos internos do bundle e os identificadores dos pacotes do iPhone e do Android. Trocar qualquer um deles faz o usuário perder dados, permissões ou a atualização automática, e ele não vê ganho nenhum.
2. **Nome de produto, que aparece e pode mudar com cuidado:** `productName` (nome do `.app`, do `.exe`, dos atalhos e da pasta de instalação do Windows), o título da janela, a bandeja, o menu, os textos de permissão do macOS, o nome dos arquivos publicados no release. Cada um é barato, mas tem efeitos de borda: no Mac o atualizador mantém o nome antigo do `.app` em disco, e no Windows as instalações antigas continuam em `Programs\Nova AI`.
3. **Marca na interface (bundle minificado):** cerca de 25 textos visíveis com "Nova", a splash inteira e os ícones. Trocar texto é barato. Refazer a splash custa uma etapa nova de remendo. Reorganizar o painel principal custa uma etapa maior, mas a região do painel não tem âncora de nenhuma etapa existente, então não briga com os remendos atuais.

Recomendação para a spec: **trocar só as camadas 2 e 3 e congelar a 1.** O app já fez isso uma vez (de "Stonic AI" para "Nova AI"). Naquela vez a pasta de dados mudou, e só passou para a nova o que estava numa lista fixa de arquivos. A camada 1 é exatamente onde aquela troca deixou estragos.

## Inventário

Custo: **baixo** quer dizer trocar uma string ou um arquivo; **médio** quer dizer etapa nova de remendo ou ajuste em vários scripts e testes; **alto** quer dizer migração de dados ou de instalação.

### Camada 1: identidade técnica (não trocar)

| Onde | Valor hoje | O que quebra se mudar | Custo |
|---|---|---|---|
| `name` do [`app/package.json`][pkg] linha 2 | `nova_dsktp` | É o nome do app para o Electron e, com ele, a pasta de dados: `~/Library/Application Support/nova_dsktp` e `%APPDATA%\nova_dsktp`. O `productName` fica dentro de `build` e não no topo, então o Electron usa o `name` ([Electron `app.getName`][el-app]; o electron-builder só mexe no `package.json` empacotado se houver `extraMetadata`, [fileTransformer.ts][eb-ft]). Mudar o nome cria uma pasta vazia: somem as chaves (`secret_key.json`), `farm_profiles`, `browser-data`, `CamLive`, `physical_mobile`, as chaves SSH do iPhone, o arquivo de falha da atualização e todo o `localStorage` (proxies salvas, identidade do iPhone, chave do Kling). O [`iphone-ssh.js`][ssh] ainda fixa `nova_dsktp` como caminho de reserva. O nome também dá o cache do atualizador (`nova_dsktp-updater`, [appInfo.ts][eb-appinfo] linha 159). | alto |
| **Armadilha:** pôr `productName` no topo do `package.json` | não existe | Tem o mesmo efeito de mudar o `name`: o Electron prefere `productName` a `name` ([app.md][el-app]) e a pasta de dados passa a ser `<productName>`. A spec deve dizer que o nome novo entra só em `build.productName` e no `dist:mac`. | alto |
| `appId` em [`package.json`][pkg] linha 77 e no `dist:mac` linha 11 | `local.nova.ai` / `local.nova.ai.mac` | **Windows:** o GUID do instalador NSIS é um UUID v5 do `appId` ([NsisTarget.ts][eb-nsis] linha 334), e as chaves de instalação e desinstalação no registro usam esse GUID ([multiUser.nsh][eb-mu] linhas 8–9). Com outro `appId`, o instalador novo não acha a instalação antiga: instala em paralelo, e a desinstalação antiga fica órfã. A documentação diz "you **should not change appId** once your application in use" ([nsis.md][eb-doc], "GUID vs Application Name"). **Mac:** é o bundle id. O [`app/README.md`][readme] linha 54 já registra que ele é mantido "para o macOS manter as permissões já concedidas" (câmera, microfone, Apple Events). | alto |
| `ASSUNTO_DA_ASSINATURA` em [`atualizador-mac-assinatura.js`][assin] linha 4 | `nova-atualizacao-mac-v1` | Entra no texto assinado de cada pacote. Os apps instalados conferem com o valor antigo: trocar recusa toda atualização do Mac com "assinatura não confere". | alto |
| Chaves de `localStorage` no bundle | 14 chaves `nova_*` (`nova_saved_proxies`, `nova_identidade_*`, `nova_iphone_proxy_*`, `nova_kling_api_key`, `nova_secret_key`...) | Trocar apaga, do ponto de vista do usuário, o que ele salvou. | médio, sem ganho |
| Eventos e ids internos | bundle: `nova-open-kling-video`, `nova-root-pulse`, aba `stonic-mobile`...; atualizador: `.nova-atualizacao-*`, `com.nova.atualizacao.troca` ([troca.js][troca] linhas 7–9) | Nada visível. Trocar só cria risco de casar com âncora de remendo. | baixo, sem ganho |
| Pacotes do celular | `com.nova.camspoofer` e `com.nova.action.*` ([`android-camera.js`][and]), `com.aquiles.novaproxy`, `com.aquiles.novalocale`, `NovaModel`, `NovaThermal` (pasta `iphone/`, cerca de 770 ocorrências de "nova") | Estão instalados nos aparelhos. Trocar exige reinstalar o tweak ou o APK em cada celular, e o app novo deixa de falar com o antigo. | alto |
| Repositório e feed: `publish` em [`package.json`][pkg] linhas 84–88 | `vinicius928e8r84/Nova-AI` | Vai gravado no `app-update.yml` de cada app instalado. Renomear o repositório funciona por redirecionamento do GitHub ([renaming-a-repository][gh-rename]), mas o redirecionamento some se alguém criar outro repositório com o nome antigo. Não é preciso renomear para trocar a marca. | médio |

### Camada 2: nome de produto (trocar com cuidado)

| Onde | Valor hoje | Efeito da troca | Custo |
|---|---|---|---|
| `build.productName` ([`package.json`][pkg] linha 78) e `--config.productName` do `dist:mac` | `Nova AI` / `Nova AI Mac` | **Mac:** muda o nome do `.app` dentro do zip e o nome no menu do sistema. Só que o atualizador próprio do Mac move o app novo **para o caminho do antigo** (`mv "$novo" "$atual"`, [atualizador-mac-troca.sh][trocash] linha 42). Quem atualiza continua com `/Applications/Nova AI Mac.app` em disco e passa a ter o nome novo dentro. Só a instalação limpa leva o nome novo ao Finder. **Windows:** muda o nome do `.exe`, dos atalhos e da pasta padrão de instalação ([targetUtil.ts][eb-tu]). Quem atualiza fica na pasta antiga, porque o instalador lê `InstallLocation` do registro ([multiUser.nsh][eb-mu] linhas 25–28). Os atalhos antigos são renomeados pelo próprio instalador ([common.nsh][eb-common] linhas 84–107). | médio |
| Caminhos fixos com o nome antigo | `Nova AI Mac` em 40 linhas fora de `docs/` (scripts de `distribuicao/`, `interface/*/README.md`, testes de `test/iphone/`, `AGENTS.md`); `Programs\Nova AI` em [`recursos-do-pc.js`][prova-pc] e `montar-insumos-windows.js`; `Nova AI.app` em [`construir-mac.sh`][build-mac] linha 33; `Nova AI-Setup-*.exe` em [`passos.js`][passos] linhas 142–144 | Com o `productName` novo, o release e as provas procuram arquivos com o nome velho. As instalações antigas continuam no caminho velho (ver linha acima), então os scripts de prova precisam aceitar os dois nomes. | médio |
| Nome dos arquivos publicados: `artifactName` do Mac ([`package.json`][pkg] linha 141), `Nova-AI-Setup` em [`passos.js`][passos], título do release `Nova AI <versão>` ([`passos.js`][passos] linha 181) | `Nova-AI-Mac-AppleSilicon-*`, `Nova-AI-Setup-*` | O feed (`latest*.yml`) leva o nome do arquivo, então o atualizador acha o nome novo. O custo está nos scripts de release e nos testes deles. | baixo |
| Título da janela | `<title>Nova AI - Assistente Avançado</title>` em [`app/dist/index.html`][html] linha 11 | É o título que aparece: o `<title>` do HTML substitui o `title: 'Nova AI'` do `BrowserWindow` ([base-window-options.md][el-bwo]). O "Assistente Avançado" está no título hoje. | baixo |
| Janela, bandeja e menu do Electron | [`main.janela.js`][janela]: `title: 'Nova AI'` (83), dica da bandeja (73), "Nova AI — Mostrar Janela" e "Sair do Nova" (60, 63); menu "Nova AI" em [`nova-desktop-parity.js`][menu] linhas 7 e 15 | Texto apenas. Os testes [`main-janela.test.js`][t-janela] e o roteiro de prova [`350/comparar.js`][r350] conferem esses textos e mudam junto. | baixo |
| Avisos de permissão do macOS | `NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSAppleEventsUsageDescription` ([`package.json`][pkg] linhas 145–147): "Nova usa a câmera..." | Texto apenas. O macOS mostra quando pede a permissão. | baixo |
| `description` ([`package.json`][pkg] linha 4) | "Nova AI - Your advanced desktop assistant." | Aparece no Windows como descrição dos atalhos e comentário do desinstalador ([installer.nsh][eb-inst] linha 137). Também tem o tom "assistente". | baixo |
| Mensagens do atualizador do Mac | "O Nova continua como estava." ([`atualizador-mac.js`][atual] linhas 9–14, [troca.js][troca], [troca.sh][trocash]) | Texto apenas, cerca de 10 frases. Os testes do atualizador conferem algumas. | baixo |
| Ícones | Mac: `public/icon-512.png` (linha 142). Windows: `public/nova.ico` (linha 153). Bandeja: `nova-icon.png` (Mac) e `nova.ico` (Windows), por [`tool-paths.js`][tp] linha 100. Logos da interface: `nova-moon-logo.png`, `nova-logo.png`, `nova-logo-2.jpg`, `icon.png`, `favicon.ico` em `app/public/` **e** em `app/dist/` (duplicados) | Trocar o conteúdo e manter os nomes dos arquivos não exige mudar código. | baixo |

### Camada 3: marca na interface (bundle minificado)

O bundle versionado [`app/dist/assets/index-Dun7lr2S.js`][bundle] (1,35 MB) já é a saída de [`interface/aplicar-patches.py`][patches]. Ele tem idêntico conteúdo (mesmo blob) ao `interface/dist/index-Dun7lr2S.patched.js`. "nova" aparece 151 vezes, contando maiúsculas e minúsculas, em 82 literais distintos. Separados:

- **Visíveis, cerca de 25 textos:** "Nova" (cabeçalho), "NOVA" (splash), "Suíte de Ferramentas do Nova", "BAIXADOR NOVA", "NOVA STUDIO"/"Nova Studio", "Nova Downloader", "Configuração do Nova", "Nova OS v1.11", "NOVA AI STUDIO" e "Nova Video Suite" (desenhados em canvas nos vídeos gerados), "NOVA SPOOF CAM // STANDBY", "⬇ NOVA GRAB", "Nova Motion Engine", "Perfil do iPhone removido do Nova." e outros. Ainda sobram resíduos da marca anterior: "FALSIFICADOR DE VÍDEO MÓVEL STONIC" (11 ocorrências de "stonic").
- **Nome que o usuário cria no iPhone:** "Nova WiFi On/Off" e "Nova BT On/Off" são atalhos que o usuário cria **à mão** no app Atalhos ([`iphone-controle.js`][ctl] linha 26, [`CONTROLS-IPHONE-WIFI-BLUETOOTH.md`][atalhos]). Mudar obriga cada usuário a renomear os atalhos, senão o Wi-Fi e o Bluetooth param de responder. Recomendo manter.
- **Tom "assistente"/"sistema" que o mapa quer tirar:** todo ele está na splash (abaixo).

**Custo de trocar os textos:** uma etapa nova em `aplicar-patches.py`, de substituição literal com âncora. Mas **não pode ser um "procurar e trocar Nova"**: "nova" é palavra comum em português e aparece em "versão nova", "Novamente", `noValidate` e nos textos do atualizador. Cada troca precisa ser feita pelo literal inteiro. Os scripts de remendo que contêm esses textos como âncora (`passos_da_conexao.py` tem "Nova WiFi On / Nova WiFi Off", [`aplicar-botao-iphone.py`][botao] e os README de `interface/`) precisam de cuidado: se o texto mudar antes deles, a âncora some e o `aplicar-patches.py` para.

**Splash:** é um componente só, `EQ=({onFinished:I})=>{...}` na linha 904 do bundle, com **4.602 bytes**. Tem o logo `nova-logo-2.jpg`, o título "NOVA" com efeito *glitch*, a barra "CARGA.SISTEMA", sete frases rotativas ("CARREGANDO REDES NEURAIS...", "ESTABELECENDO CONEXÃO SEGURA"...), o rodapé fixo "HOST: CLIENTE NOVA / PORTA: SEGURA 443 / ID: 8X-992-AZ / VER: 1.1.14" (versão escrita à mão e desatualizada) e **cinco links de redes sociais, todos com `href:"#"`**, ou seja, ícones que não levam a lugar nenhum. Tirar as redes sociais é cortar um bloco. Refazer a splash inteira é trocar o corpo de um componente delimitado. É uma etapa nova de custo baixo a médio. O som de abertura e o `onFinished` podem ser mantidos.

**Painel principal:** é o `return` da função `ZII()` na linha 1292. Do `b.jsxs("header"...` até antes do `b.jsxs("nav"` (barra de baixo do celular), são **12.955 bytes**. Tem o cabeçalho com o logo e cinco botões, uma coluna de "status" com cinco botões grandes e a "Suíte de Ferramentas do Nova", uma grade de dez cartões. Todos os cartões chamam setters de estado que já existem (`J`, `TI`, `Q`, `C`, `xl`, `el`, `Kl`, `sG`, `cl`, `B`), então dá para reorganizar o painel sem tocar nos modais. Os modais vêm depois do `nav` e continuam iguais.

- **O que pesa a favor:** conferi as âncoras de todas as 10 etapas de `aplicar-patches.py` (`--ancoras`) contra o bundle. **Nenhuma cai na região da splash nem na do painel**, então uma etapa de layout não colide com os remendos atuais. O bundle não é recompilado (não há fonte, [#117][i117]), então os nomes minificados (`ZII`, `EQ`, `J`...) são estáveis enquanto o bundle base não mudar.
- **O que pesa contra:** o layout é escrito como JSX compilado à mão (`b.jsx(...)`), só com classes Tailwind **que já existem no CSS gerado**. Uma classe nova não tem estilo, então o que faltar vai em `style:{...}` inline. Nenhum teste mostra o painel: a prova é abrir o app.
- **Porte:** o precedente é a etapa `sem-assistente` da #504. Um painel novo é **uma etapa**, que troca cerca de 13 KB por outro bloco de tamanho parecido, mais a âncora e o teste em `test/iphone/aplicar-patches.test.js`. Estimo de meio a um dia de agente, mais a prova visual. Uma direção visual com componente novo (animação, rota, tela nova) custa bem mais.

## O que a troca de "Stonic AI" para "Nova AI" ensina

[`main.caminhos.js`][caminhos] (linhas 22–28) procura `Application Support/Stonic AI` e copia para a pasta nova uma lista fixa de arquivos: 16 na `main`, e só o `secret_key.json` depois da #504. Na troca anterior, portanto, a pasta de dados mudou de nome. O que não estava na lista ficou para trás: perfis do navegador, `localStorage` e os dados criados depois daquela lista. Os textos "STONIC" ainda estão no bundle. Com o `name` fixo em `nova_dsktp`, não há migração a fazer desta vez.

## Coisas vistas no caminho

- `app.setAppUserModelId('com.nova.ai')` ([`main.janela.js`][janela] linha 115) é diferente do `appId` `local.nova.ai` que o instalador NSIS grava nos atalhos ([installer.nsh][eb-inst] linhas 200 e 209). A documentação pede os dois iguais ([nsis.md][eb-doc]) por causa das notificações.
- A tela "FAZER UPGRADE PARA LICENÇA PRO" (preço em rúpias) está no bundle, mas parece inalcançável: nada em `ZII` chama o `$I` que a abre.

## O que não foi provado

- Não rodei o app, o instalador nem uma atualização com outro `productName`. Os efeitos no Mac e no Windows vêm do código do atualizador e do electron-builder 26.18.0 (a versão do `package.json`).
- Não confirmei o que o `app/README.md` afirma: que o macOS mantém as permissões entre versões com assinatura ad hoc (`identity: "-"`) se o bundle id for igual.

[pkg]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/package.json
[readme]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/README.md#L54
[ssh]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/iphone-ssh.js#L12
[assin]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/atualizador-mac-assinatura.js#L4
[and]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/android-camera.js
[troca]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/atualizador-mac-troca.js
[trocash]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/atualizador-mac-troca.sh#L42
[atual]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/atualizador-mac.js
[prova-pc]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/scripts/prova/recursos-do-pc.js
[build-mac]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/scripts/release/construir-mac.sh#L33
[passos]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/scripts/release/passos.js
[html]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/dist/index.html#L11
[janela]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/main.janela.js
[menu]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/nova-desktop-parity.js
[t-janela]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/test/main-janela.test.js
[r350]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/scripts/prova/roteiros/350/comparar.js
[tp]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/tool-paths.js#L100
[bundle]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/dist/assets/index-Dun7lr2S.js
[patches]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/interface/aplicar-patches.py
[ctl]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/services/iphone-controle.js#L26
[atalhos]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/iphone/CONTROLS-IPHONE-WIFI-BLUETOOTH.md
[botao]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/interface/controle-do-celular/iphone/aplicar-botao-iphone.py
[caminhos]: https://github.com/vinicius928e8r84/Nova-AI/blob/dea3c13/app/electron/main.caminhos.js#L22-L28
[i117]: https://github.com/vinicius928e8r84/Nova-AI/issues/117
[el-app]: https://github.com/electron/electron/blob/v34.5.8/docs/api/app.md#appgetname
[el-bwo]: https://github.com/electron/electron/blob/v34.5.8/docs/api/structures/base-window-options.md
[eb-ft]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/packages/app-builder-lib/src/fileTransformer.ts#L109-L127
[eb-appinfo]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/packages/app-builder-lib/src/appInfo.ts#L155-L161
[eb-nsis]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/packages/app-builder-lib/src/targets/nsis/NsisTarget.ts#L334-L343
[eb-mu]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/packages/app-builder-lib/templates/nsis/multiUser.nsh#L8-L28
[eb-common]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/packages/app-builder-lib/templates/nsis/common.nsh#L84-L107
[eb-inst]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/packages/app-builder-lib/templates/nsis/include/installer.nsh
[eb-tu]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/packages/app-builder-lib/src/targets/targetUtil.ts#L39-L41
[eb-doc]: https://github.com/electron-userland/electron-builder/blob/electron-builder%4026.18.0/website/docs/nsis.md#guid-vs-application-name
[gh-rename]: https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository
