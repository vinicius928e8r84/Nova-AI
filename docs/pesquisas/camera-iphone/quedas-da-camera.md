# Quedas da câmera nos cinco apps

Pesquisa do ticket "Pesquisa: medir as quedas da câmera nos cinco apps", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Pergunta: quando, onde e por que a injeção da câmera cai, quantos grafos parados sobram vivos fora do app Câmera e quantos buffers a gravação em filme precisa.

Medido em 01/12/2026 no iPhone 8 Plus de prova (iOS 16.7.16), com o pacote de teste `0.1-41+quedas1`, em duas sessões do Mac de prova. **Dois dos cinco apps não foram medidos: TikTok e WhatsApp não estão instalados no 8 Plus.**

## Resposta curta

- **A injeção não caiu nenhuma vez na Câmera nem no Instagram** nos cenários feitos (abrir e fechar, trocar frontal e traseira, foto, vídeo, segundo plano e volta, sessão de cerca de 4 minutos). Nenhum evento "falhou" e a marca de falha ficou desligada.
- **No Safari a injeção segura, mas o serviço de mídia (`mediaserverd`) cai** quando a câmera é aberta e fechada várias vezes seguidas (10 ciclos de 3 s: 4 reinícios). Com 6 ciclos de 10 s não caiu. Nenhum evento "falhou" veio junto: o pacote de teste não vê essa queda, só o relatório de falha do sistema e a troca do número do processo.
- **A queda que o pacote registra como "falhou" só apareceu na Câmera em modo câmera lenta/rápida** (saída física sem papel conhecido) e ao testar orçamento 0 (o sistema recusa). Nos dois casos a marca de falha fica presa: o Nova recusa religar até alguém reiniciar o serviço de mídia.
- **Grafos que sobram**: 1 por vez que a câmera fecha em app fora da Câmera (Safari, Instagram): 6 fechamentos espaçados no Safari deram 6 paradas puladas, e 28 ao todo na medição, 0 na Câmera. Eles **não morrem com o app**: depois de encerrar o Safari a memória do serviço de mídia ficou em 40 MB (27 MB com o serviço recém-iniciado), por 38 s. Só reiniciar o serviço de mídia limpa.
- **Buffers da gravação em filme**: o mínimo é **1**. Zero o sistema recusa ("Initial semaphore value must be non-zero"). De 1 a 6 o resultado é igual: cerca de 13,4 quadros por segundo, nenhum travamento, nenhuma queda. O orçamento não é o gargalo: a câmera real gravou 30,1 quadros por segundo no mesmo aparelho.

## Como se mediu

- Pacote de teste instalado no 8 Plus, com a cópia do pacote anterior guardada fora do repositório. No fim, o pacote anterior voltou: versão `0.1-41` e os `sha256` do `.dylib`, do `.plist` e do arquivo de controle iguais aos de antes.
- Mesma rota do Nova: os serviços do app (CAM LIVE e o controle da câmera do iPhone) rodando no Mac com pasta de dados temporária, mandando quadros de teste a 30 por segundo e silêncio de áudio. Injeção ligada contínua para todos os apps, que é o que o Nova liga hoje.
- Um vigia lia o estado e o registro de quedas do aparelho a cada 1,5 s, e o log marcava cada cenário.
- Safari: página de teste local que pede câmera (traseira, frontal, de novo traseira), com trava de tela, e uma segunda que abre e fecha a câmera 10 vezes (3 s por ciclo) ou 6 vezes (10 s por ciclo). O formato que o Safari recebeu foi 480×640 a 30 quadros por segundo, nas duas câmeras.
- Instagram: câmera dos stories, com a conta que já estava no aparelho. Nada foi publicado: o vídeo do teste foi descartado.
- Para o orçamento de buffers foi montada uma variante descartável do pacote (a mesma, com o valor do orçamento lido do arquivo de controle), que não vai para a `main`.

## Tabela de quedas

"Estado" é o que o Mac leu do aparelho: `faulted=false` (marca de falha desligada), `contextLimitHits=0`, `graphCommitFailures=0`, salvo onde diz o contrário. "USB não preparada" é a mensagem "A transmissão USB ainda não está preparada".

| App | Cenário | Quedas | Motivo | Estado | USB não preparada |
|---|---|---|---|---|---|
| Câmera | abrir e fechar, 3 vezes | 0 | | normal; paradas repassadas ao original | não |
| Câmera | trocar frontal e traseira (em foto), 2 trocas | 0 | | normal; frontal abre 1 contexto, traseira 2 | não |
| Câmera | foto traseira | 0 | | normal; 1 pedido de foto, 1 foto entregue | não |
| Câmera | vídeo traseiro, 12 a 15 s | 0 | | normal; orçamento trocado de 0 para 1 uma vez por abertura em modo vídeo | não |
| Câmera | segundo plano 15 s e volta | 0 | | normal | não |
| Câmera | sessão longa, 3 min 48 s | 0 | | normal | não |
| Câmera | modo câmera lenta e câmera rápida | sim, repetida | saída física sem papel conhecido | `faulted=true`; 12 eventos "falhou" em 12 processos diferentes do serviço de mídia, em 70 s; o sistema abriu um relatório de vigilância (serviço de mídia preso na partida) | sim, o Nova recusou iniciar ("ponte precisa ser a versão 0.1-39 ... hooks prontos") |
| Câmera | foto e vídeo na frontal | não medido | | | |
| Safari | câmera pedida por site, traseira, frontal e traseira de novo | 0 | | normal; 1 parada pulada por fechamento | não |
| Safari | sessão longa, 6 min | 0 | | normal | não |
| Safari | 10 aberturas e fechamentos seguidos (3 s cada) | 4 reinícios do serviço de mídia | nenhum evento do pacote; relatório de falha do sistema (ver "Causa") | contador zerado a cada reinício; 8 grafos parados antes da primeira queda (6 de antes, espaçados, e 2 dos ciclos) e 3 antes de cada uma das outras | não |
| Safari | 6 aberturas e fechamentos espaçados (10 s) | 0 | | normal; 6 paradas puladas | não |
| Safari | segundo plano | não medido | | | |
| Instagram | câmera dos stories | 0 | | normal; app dono do grafo `com.burbn.instagram`; imagem de teste visível | não |
| Instagram | trocar frontal e traseira, 2 trocas | 0 | | 2 paradas puladas | não |
| Instagram | vídeo de 5 s | 0 | | 1 parada pulada; o vídeo do teste aparece na tela de envio | não |
| Instagram | segundo plano 12 s e volta | 0 | | 1 parada pulada | não |
| Instagram | sessão longa, 3 min 56 s | 0 | | normal; mesmo processo do serviço de mídia | não |
| Instagram | foto | não medido (não deixar rascunho na conta) | | | |
| TikTok | todos | não medido: app não instalado no 8 Plus | | | |
| WhatsApp | todos | não medido: app não instalado no 8 Plus | | | |
| qualquer | orçamento de buffers 0 (variante de teste) | 1 | exceção no commit: `NSInternalInconsistencyException`, "Initial semaphore value must be non-zero" | `faulted=true`, `graphCommitFailures=1` | sim, até reiniciar o serviço de mídia |

"USB não preparada" apareceu em três situações, nenhuma na injeção em si: (1) a marca de falha presa, acima; (2) duas vezes o aparelho sumiu do USB do Mac por 16 e 40 s (a segunda logo depois de reiniciar o serviço de mídia) e o serviço do CAM LIVE parou com "O túnel USB foi encerrado"; (3) por desenho, em todo quadro mandado antes de o serviço iniciar. Na segunda queda de USB o serviço religou sozinho quando o aparelho voltou; na primeira foi preciso religar à mão, porque o script de teste ainda não religava.

## Causa

- **Safari, serviço de mídia cai em aberturas rápidas.** O único relatório de falha gravado (aborto, `SIGABRT`) mostra uma exceção de Objective-C não tratada em `-[BWRemoteQueueSinkNode renderSampleBuffer:forInput:]`, chamada de dentro do gancho da ponte (`bridgeQueueSinkRender`, `iphone/camera/Saidas.m`). Esse gancho deixa a exceção subir quando a amostra não está marcada como redirecionada, e a ponte esquece o grafo ao pulá-lo (`esquecerGrafo`). Leitura mais provável: um grafo parado que a ponte já esqueceu ainda recebe quadros do sensor real, e o original lança a exceção. É hipótese forte pela pilha, não provada: os outros três reinícios não deixaram relatório. Aconteceu com 3 a 8 grafos parados e nova abertura em até 3 s; com 6 grafos parados e aberturas espaçadas (cerca de 10 s) não aconteceu, nas duas sessões.
- **Modo câmera lenta/rápida.** O grafo desses modos liga uma saída física que a ponte não conhece (`roleForOutput` não acha o papel). A ponte marca "falhou" e o serviço de mídia reinicia em laço enquanto o app da Câmera insiste.
- **Marca de falha presa.** `g_faulted` só é ligada, nunca desligada (`iphone/camera/Grafo.m`, `CicloDoGrafo.m`). O Nova só considera a ponte pronta com a marca desligada (`ios-camera.js`). Resultado: depois de qualquer "falhou", só reiniciar o serviço de mídia volta ao normal.
- **Orçamento 0.** É o valor que o sistema pede para os nós de contrapressão desses grafos; a ponte troca por 1. Com 0 o próprio sistema recusa o grafo.

## Os dois números

**1. Grafos que sobram vivos fora da Câmera: 1 por fechamento.**

| Medida | Resultado |
|---|---|
| Paradas puladas (grafo fora da Câmera que a ponte não repassa ao original) | 28 ao todo: Safari 23, Instagram 5. Câmera: 0. Nos 6 fechamentos espaçados do Safari: 6 |
| Memória do serviço de mídia, recém-iniciado | 27 MB |
| Com 6 grafos parados do Safari | 41 MB (cerca de 2 MB por grafo, imagem 480×640) |
| Com 5 do Instagram e a câmera dos stories aberta | 88 MB (cerca de 10 MB por grafo, contando o ativo) |
| Safari encerrado (aplicativo e processo de vídeo da página), 38 s depois | 40 MB: não liberou |

Fica de fora o tempo que o sistema leva, se leva, para derrubar esses grafos sozinho: esperei 38 s. Também fica de fora a Câmera aberta junto: com ela a memória foi a 221 MB, então a conta "por grafo" só vale com a Câmera fechada.

**2. Buffers da gravação em filme: 1.**

| Orçamento | Gravação de 15 s (Câmera, vídeo, traseira) |
|---|---|
| 0 | o sistema recusa o grafo (exceção no commit); não gravou |
| 1, 2, 3, 4 e 6 | 209 a 211 quadros em 15,6 s: 13,3 a 13,5 por segundo; maior intervalo entre quadros de 83 a 91 ms; nenhum travamento nem queda; vídeo 1920×1080 com a imagem de teste (não preta) |
| câmera real, injeção desligada | 471 quadros em 15,7 s: 30,1 por segundo; maior intervalo de 33 ms |

Com fonte a 15 quadros por segundo a gravação saiu igual (13,5 por segundo), então o ritmo também não depende da fonte. A causa dos 13,4 quadros por segundo não foi medida. Não é o orçamento de buffers.

## O que não foi medido

- TikTok e WhatsApp: apps ausentes no 8 Plus. O dono precisa instalar e entrar na conta.
- Foto e vídeo da Câmera na frontal; foto no Instagram; Safari em segundo plano.
- Se o sistema derruba sozinho os grafos parados depois de mais de 38 s.
- A causa exata dos reinícios do Safari além do primeiro relatório, e o limite exato de grafos parados que dispara a queda.
- O ritmo de 13,4 quadros por segundo: causa.
- Foram vistos dois sumiços do aparelho no USB do Mac (16 e 40 s); sem relação clara com a injeção, e já havia sumiços antes de qualquer teste.
