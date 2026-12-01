# Exclusões do CodeScene

Esta é a lista que vai no painel do CodeScene, em Configuração do projeto › Exclusions & Filters › "Exclude content". Cada linha leva o nome do repositório na frente, como a documentação do CodeScene pede ("Exclude Specific Files and Folders from an Analysis").

```text
Nova-AI/**/index-Dun7lr2S*.js
Nova-AI/app/dist/assets/face-api.esm-*.js
Nova-AI/app/dist/assets/face_mesh-*.js
Nova-AI/**/marked.min.js
```

| Linha | O que tira da análise | Por quê |
| --- | --- | --- |
| `**/index-Dun7lr2S*.js` | O bundle da interface (`app/dist/assets/`) e a cópia reescrita em `interface/dist/` | Código gerado e minificado, sem fonte no repositório |
| `app/dist/assets/face-api.esm-*.js` | face-api | Biblioteca de terceiros embarcada pronta |
| `app/dist/assets/face_mesh-*.js` | MediaPipe Face Mesh | Biblioteca de terceiros embarcada pronta |
| `**/marked.min.js` | marked, em `app/electron/pwa/` | Biblioteca de terceiros minificada |

As pastas `{iphone,interface,distribuicao}/**/backup-*/` saíram da lista porque o repositório já não tem nenhum arquivo nelas (as cópias foram apagadas, e o histórico do git guarda os originais); `scripts/regras/configuracao.json` continua isentando-as nas regras. Se uma PR voltar a versionar código nelas, ela acrescenta a linha de volta, pois o teste confere que toda linha da lista casa com algum arquivo. A cópia do arquivo anterior do app instalado não fica no repositório: vai para `~/Nova-AI-reservas/` (`AGENTS.md` seção 5).

`app/dist/` inteira **não** sai: `app/dist/cam-live.js` e `app/dist/cam-live-audio.js` são código do CAM LIVE escrito à mão, carregado por `<script>` no `index.html`.

## Filtro por extensão

O painel tem ainda um filtro por extensão, o campo `exclusionfilter` da configuração do projeto, separado da lista acima. Ele guarda estas oito extensões, unidas por `;`:

```text
*.json
*.yml
*.sh
*.md
*.min.js
*.txt
*.html
*.css
```

O `*.h` saiu do filtro em 28/11, no começo da fase do iPhone (decisão 3 da [#134](https://github.com/vinicius928e8r84/Nova-AI/issues/134)), para o painel dar nota aos `.h` do proxy e ao `Pipeline.h`. O `exclusoes.test.js` barra a volta dele e de qualquer outra extensão de código que o painel analisa.

## Uma lista só

A lista `ignorarCodigo` de `scripts/regras/configuracao.json` (o que as regras do repositório isentam) e esta dizem a mesma coisa. `scripts/regras/test/exclusoes.test.js` confere, com os arquivos que o git versiona:

1. todo arquivo que esta lista tira da análise também é isento nas regras;
2. todo arquivo de código que as regras isentam também sai da análise;
3. toda linha desta lista ainda casa com algum arquivo.

Mudar uma das duas listas é mudar a outra na mesma PR. Mudar `configuracao.json` é mudar as regras: PR própria, atenção ALTA, revisão do dono (`CONTRIBUTING.md`). O painel do CodeScene não se atualiza sozinho: depois do merge, alguém aplica o bloco acima no painel pela sequência da próxima seção e roda uma análise nova.

## Aplicar e conferir no painel

O endereço do painel vem da variável `$PAINEL` e o token de `~/.codescene/nova-ai-token`; nenhum dos dois se escreve neste repositório. O projeto do Nova-AI é o de número 2. Todas as chamadas levam o cabeçalho `Authorization: Bearer <token>`.

1. Ler o que o painel guarda hoje: `GET $PAINEL/api/v2/projects/2/export/configuration/json`, campo `config.excludecontent`.
2. Mandar o bloco acima com as linhas unidas por `;`: `PUT $PAINEL/api/v2/projects/2`, corpo `{"config":{"excludecontent":"<linhas unidas por ;>"}}`.
3. Ler de novo (passo 1) e conferir que a string é igual ao bloco unido por `;`. Se não for, não siga.
4. Disparar a análise: `POST $PAINEL/api/v2/projects/2/run-analysis`.

Depois da análise, a conferência é na lista de `GET $PAINEL/api/v2/projects/2/analyses/latest/files`: nenhum caminho pode casar com as linhas do bloco.

Sem o token à mão, a mesma lista se aplica pela tela: Configuração do projeto › Exclusions & Filters › "Exclude content", uma linha por entrada. A conferência da análise é a mesma.

## Avisos suprimidos um a um

Fora das exclusões, o painel guarda avisos suprimidos método por método (o link Suppress do comentário do check da PR). Hoje são dois, e só estes:

| Arquivo | Método | Aviso | Por quê | Decidido |
| --- | --- | --- | --- | --- |
| `iphone/modelo/GanchosSysctl.m` | `ganchoSysctlbyname` (5 argumentos) | Excess Number of Function Arguments | O gancho substitui o `sysctlbyname` da libc e tem de ter a assinatura dele (ABI); nada a juntar num objeto | dono, 28/11, PR #310 |
| `iphone/modelo/GanchosSysctl.m` | `ganchoSysctl` (6 argumentos) | Excess Number of Function Arguments | Mesma razão, para o `sysctl` da libc | dono, 28/11, PR #310 |

Suprimir outro aviso é decisão do dono. Um gancho de função do sistema com a mesma razão entra nesta tabela na PR que o cria.

O Suppress vale para o check da PR; a nota do arquivo na análise completa continua contando o aviso. Para a nota, vale a regra da seção seguinte.

## Regras de nota guardadas no painel

O Nova-AI não guarda `.codescene/` nem `@codescene` (regra L14). A exceção abaixo mora só no painel: um repositório git pequeno dentro do contêiner do painel, `nova-ai-regras`, sem remoto público, com um único arquivo, `.codescene/code-health-rules.json`. Ele é o segundo repositório do projeto 2 e está no campo "Repository with global code health rules" (aba Hotspots da configuração do projeto). O painel lê as regras na análise completa, e o check da PR (análise delta) usa as da última análise completa.

| Arquivo (caminho exato, sem curinga) | Regra | Peso | Por quê | Decidido |
| --- | --- | --- | --- | --- |
| `iphone/modelo/GanchosSysctl.m` | Excess Number of Function Arguments | 0.0 | Os ganchos têm a assinatura do `sysctl`/`sysctlbyname` da libc (ABI), como na tabela acima | dono, 30/11 (L14/L18) |
| `iphone/camera/Grafo.m` | Excess Number of Function Arguments | 0.0 | Mesma razão, para as funções da ponte da câmera; o arquivo entrou na `main` pela #313 | dono, 30/11 (L14/L18) |

Risco: o painel não aceita endereço `file://`, então o projeto aponta `nova-ai-regras` para um endereço que não existe, e um `insteadOf` no `.gitconfig` do usuário do painel troca esse endereço pelo caminho local. Esse `.gitconfig` fica em `/codescene`, um volume anônimo do contêiner: se o contêiner for recriado (não só reiniciado), o `insteadOf` some e a análise completa falha até alguém o pôr de volta. O repositório de regras em si fica em `/opencleancode/regras-codescene/`, no volume nomeado, e sobrevive.

Como desfazer, pela interface ou pela API REST do painel (versão 7.5.20): esvaziar o campo "Repository with global code health rules" (`PUT /api/v2/projects/2` com `global-code-health-custom-rules` vazio), tirar o repositório `nova-ai-regras` do projeto (`DELETE /api/v2/projects/2/repository/remove`) e rodar uma análise nova. Mudar ou acrescentar regra é decisão do dono e entra nesta tabela na mesma hora.

## Exceções por PR

Isto não é exclusão do painel: o arquivo continua analisado. É a exceção de um check de PR, dada pelo dono e valendo só para a PR dita.

### PR #313 (lote 27, #235): os nove `.m` novos da ponte da câmera

O `Tweak.x` tinha a extensão `.x`, que o painel não analisa, então nunca teve nota. Ao virar nove `.m` por uma divisão mecânica, o código ruim de sempre apareceu como arquivo novo e reprovou o gate "New code is healthy" (nove arquivos abaixo de 10) e o de regras críticas (67 achados). Exceção do dono (28/11): CodeScene vermelho aceito só nesta PR; os achados ficam visíveis e são corrigidos nos lotes 28 a 36. Nenhuma supressão foi feita. Motivo: corte mecânico do `Tweak.x` (#235), código movido sem mudança, refatorado nos lotes 28 a 36 (#236 a #244). Esses lotes continuam cobrados normalmente: os `.m` já existirão e o gate compara com a nota anterior.

| Arquivo | Achados | Funções |
| --- | ---: | --- |
| `iphone/camera/Audio.m` | 6 | `bridgeMovieSinkRender`, `fetchAudio`, `sampleWithAudioPacket` |
| `iphone/camera/CicloDoGrafo.m` | 8 | `bridgeGraphCommit`, `bridgeGraphStart`, `bridgeGraphStop`, `resumeContextConnections`, `suppressedPhysicalStart` |
| `iphone/camera/Controle.m` | 9 | `httpGetOverUnix`, `isCameraSocketPath`, `isHexTokenPath`, `readControl` |
| `iphone/camera/Estado.m` | 1 | `saveStatus` |
| `iphone/camera/Foto.m` | 12 | `bridgeDevicePrepare`, `bridgeGNRRender`, `bridgeOutputEmit`, `bridgeStreamPrepareStill` |
| `iphone/camera/Ganchos.m` | 3 | `installHooks` |
| `iphone/camera/Grafo.m` | 8 | `createVideoSourceWithFormat`, `redirectedConnect` |
| `iphone/camera/Quadros.m` | 15 | `VCPDrawFrame`, `copySample`, `imageFromJPEG`, `produce`, `startProducer` |
| `iphone/camera/Saidas.m` | 5 | `bridgeCompressorRender`, `bridgeQueueSinkRender` |
