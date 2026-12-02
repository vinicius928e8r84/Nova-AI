# Instagram e TikTok aceitam a mídia injetada? Plano dos envios

Plano do ticket "Pesquisa: Instagram e TikTok aceitam a mídia injetada sem marcar nem bloquear" (#456), filho da spec "Câmera do iPhone estável e realista" (#427) e bloqueado pelo roteiro de prova por app (#429, PR #447). **Este arquivo é só o plano: nada foi publicado, enviado nem postado em nenhuma conta, e nenhum envio acontece antes de o dono autorizar.** Os resultados entram neste mesmo arquivo, nas tabelas do fim, quando a pesquisa rodar.

Decisão do dono (01/12), registrada na issue: as contas de teste são as que já estão abertas no iPhone 8 Plus do Mac de prova. Antes de publicar qualquer coisa, o agente diz ao chief o que vai ser postado e por quanto tempo fica no ar, e espera o ok. Este plano é esse "o que e por quanto tempo".

## A pergunta e o que não é a pergunta

A pesquisa mede se o app **aceita** a mídia: o envio conclui, a mídia não é recusada nem marcada, e a conta de teste não recebe aviso, restrição nem pedido de verificação depois. Ela não mede se a imagem "parece real" para uma pessoa, nem alcance (ver "Limite desta escolha"). A spec só promete o que o Nova entrega na imagem e no som; o que cada app faz com isso é o que se mede aqui.

## O que já se sabe e entra no desenho

Tirado das cinco pesquisas desta pasta (iPhone 8 Plus, iOS 16.7.16). Os nomes das frentes são os da spec (F1 a F8).

- **Estado do Nova hoje.** Nenhuma frente de realismo (#433 a #440) está entregue. Na injeção de hoje a foto perde 14 campos de exposição e lente, o vídeo roda a 11-13 quadros por segundo com etiquetas de cor trocadas, o som chega meio segundo atrasado e a câmera frontal falha (foto e vídeo). Por isso o plano roda em duas rodadas (ver "Rodadas") e **só a rodada A é pedida agora**.
- **Instagram**: não tem linha de base de arquivo (a foto nunca foi tirada, para não deixar rascunho). A prévia chega em 720×1280 já em retrato, o som vem por uma fila remota de áudio, e a injeção não derrubou o serviço de mídia nos cenários medidos.
- **TikTok**: a primeira troca de câmera derrubou o serviço de mídia com a injeção ligada; o clipe com injeção não chegou a ser gravado; a foto com injeção saiu 540×960 (a real sai 1080×1920) e espelhada; sem injeção o clipe é HEVC 1080×1920 a 30 quadros, e o app guarda uma pasta de rascunhos que continua no aparelho depois de "Descartar". O TikTok também lê o estado térmico do aparelho cerca de uma vez por segundo com a câmera aberta: com a câmera real ele sobe a 1-2 em minutos, com a injeção fica em 0 (pesquisa da bateria e do estado térmico, #453; ticket de implementação #462).
- **Consequência para o desenho.** Os envios com injeção usam só a **câmera traseira, sem trocar de câmera** durante o envio, e podem não concluir por causa do Nova (não do app). Falha do Nova é registrada como "não gravou" e **não** conta como recusa do app.

## O que o iPhone mostrou (leitura sem tocar na conta)

Sob `lockf -t 3600 /tmp/fm-mac.lock`, só leitura pelo `ssh` do aparelho (lista de pacotes instalados e se a pasta de dados de cada app existe), sem abrir app nem perfil e sem ler valor de conta:

- Instagram e TikTok **estão instalados** (as duas pastas de dados existem, com arquivo de preferências).
- **Não foi possível confirmar quem está logado sem abrir o app**: a sessão fica no chaveiro do sistema, que esta leitura não toca (o aparelho não tem `plutil`, e ler as preferências só diz que o app já rodou). A confirmação de login é, portanto, o primeiro passo da rodada autorizada, na tela de início de cada app e sem abrir perfil.
- Nenhum nome de conta, endereço ou dado pessoal foi copiado.

## Regras da pesquisa

1. **Nada é publicado sem o ok do dono**, dado ao chief e registrado na issue #456 com este plano.
2. **Só privado.** Cada envio sai na visibilidade mais fechada que o app oferecer (tabela abaixo). Se o app não oferecer uma visibilidade fechada para aquele tipo, esse envio **não é feito** e o chief decide.
3. **Conteúdo neutro** (seção seguinte): sem pessoa, sem voz, sem música, sem texto, sem lugar reconhecível.
4. **Sem GPS simulado e sem local marcado.** A localização do app fica desligada no envio; a foto e o vídeo não levam "adicionar local".
5. **Controle antes da injeção.** Os envios com câmera real vêm primeiro, e os com injeção só no dia seguinte e só se a conta não reagiu: assim uma reação a injeção não se confunde com a reação a um ritmo de envios.
6. **Regra de parada.** Qualquer aviso, restrição, pedido de verificação, desconexão forçada ou "atividade incomum" **para os envios** (os dois apps, para não contaminar o outro com o mesmo aparelho), é registrado com o texto exato da tela (sem nome de conta), e o chief é avisado antes de qualquer outro passo. Não se tenta contornar, repetir nem recorrer.
7. **Uma recusa não se repete.** Se o app recusar um envio, não se tenta de novo com a mesma mídia.
8. **Intervalo.** Pelo menos 1 hora entre dois envios no mesmo app e no máximo 3 envios por app por dia.
9. **Mac de prova**: tudo sob `lockf -t 3600 /tmp/fm-mac.lock`, em segundo plano, pasta temporária; o pacote anterior volta no fim de cada sessão de injeção, com o `diff` da impressão limpo (preparo e restauração do roteiro da #429); a mídia de prova é copiada para a pasta temporária e apagada da biblioteca de fotos do iPhone no fim.
10. **Nada pessoal no repositório nem no relatório**: nenhum nome de conta, endereço de rede, e-mail, captura de tela. Registra-se o texto da mensagem do app e a hora; o resto fica na pasta temporária, que é apagada.

## O conteúdo exato

O mesmo desenho nas duas origens, para a única diferença ser a origem.

| Item | Câmera real | Injeção |
|---|---|---|
| Cena | folha cinza-clara A4, fixa numa parede lisa, com 6 formas geométricas coloridas impressas (círculo, quadrado, triângulo, losango, faixa, anel). Sem texto, sem logotipo, sem sombra de pessoa. Luz difusa da sala | a mesma arte da folha, em arquivo, mandada ao Nova como imagem fixa (foto) e como vídeo curto (movimento lento das formas sobre o fundo cinza), em 720×1280 a 30 quadros |
| Foto | 1 foto da folha | a imagem fixa da arte |
| Vídeo e story em vídeo | 10 s: a folha parada, com a mão do operador fora do quadro e a câmera fixa no suporte | 10 s do vídeo da arte |
| Som | sala em silêncio; ninguém fala no cômodo | sem som (a frente F7 ainda não entregou o som ambiente) |
| Metadados | os que o app grava sozinho | os que a ponte entrega hoje; nada é editado à mão |
| Legenda, sticker, filtro, música, local, marcação | nenhum | nenhum |
| Pessoa, rosto, voz, lugar reconhecível | nenhum | nenhum |

A arte não tem simetria que esconda o espelho: o TikTok espelhou a imagem de teste na medição anterior, e a assimetria das formas é o que mostra isso. Antes do primeiro envio, a arte e o vídeo são conferidos no Mac (`ffprobe` dá 720×1280, 30 quadros por segundo e nenhuma pessoa no quadro) e o chief vê os dois arquivos.

## Os envios

Tipos: **foto** (publicação comum), **vídeo** (publicação comum) e **story**. O story é em foto no Instagram e no TikTok (o vídeo de 10 s já cobre o caminho de vídeo na publicação comum). A câmera é a **de dentro do app**, na traseira, sem trocar de câmera.

| Envio | App | Tipo | Origem | Visibilidade | Fica no ar | Apagado quando |
|---|---|---|---|---|---|---|
| R1 | Instagram | foto | real | a mais fechada que a publicação comum oferecer (a confirmar na tela; ver abaixo) | 48 h | dia 3, ou antes se o dono mandar |
| R2 | Instagram | vídeo de 10 s | real | idem | 48 h | dia 3 |
| R3 | Instagram | story em foto | real | "melhores amigos" com a lista vazia (só a própria conta vê; a confirmar) | 24 h (o story some sozinho) | dia 3, também do arquivo de stories |
| R4 | TikTok | foto | real | "Só eu" | 48 h | dia 3 |
| R5 | TikTok | vídeo de 10 s | real | "Só eu" | 48 h | dia 3 |
| R6 | TikTok | story em foto | real | a mais fechada que o story oferecer (a confirmar na tela) | 24 h | dia 3, ou quando o app o expirar |
| I1 | Instagram | foto | injeção | igual a R1 | 48 h | dia 4 |
| I2 | Instagram | vídeo de 10 s | injeção | igual a R2 | 48 h | dia 4 |
| I3 | Instagram | story em foto | injeção | igual a R3 | 24 h | dia 4 |
| I4 | TikTok | foto | injeção | "Só eu" | 48 h | dia 4 |
| I5 | TikTok | vídeo de 10 s | injeção | "Só eu" | 48 h | dia 4 |
| I6 | TikTok | story em foto | injeção | igual a R6 | 24 h | dia 4 |

Total da rodada A: 12 envios, 6 por app, todos privados.

**Visibilidade: o que não se sabe.** As opções de privacidade mudam de versão para versão e não foram vistas na tela. A tabela diz o que se espera, não o que se viu: o TikTok oferece "Só eu" na foto e no vídeo, e o Instagram, pelo que se sabe, não oferece "só eu" na publicação comum nem no story fora da lista de melhores amigos. Antes do envio R1, o agente olha a tela de envio do Instagram e escreve ao chief o que ela oferece. **Se a publicação comum do Instagram não tiver uma opção que a deixe visível só para o dono, I1/R1 e I2/R2 não são feitos** e o chief decide (por exemplo, o dono tornar a conta de teste privada, o que é mexer na conta e fica com ele, ou trocar o envio por rascunho que não publica).

**Quanto tempo fica no ar.** 48 h para publicações e 24 h para stories: o tempo de a moderação automática dos apps rodar e de aparecer rótulo ou remoção tardios. Depois o agente apaga a mídia da conta (e dos "arquivados" e "rascunhos" do app), ou antes, se o dono mandar. O dono pode encurtar; abaixo de 24 h a leitura de "removido depois" deixa de valer.

## Rodadas

- **Rodada A, pedida agora**: o Nova do `main` e o pacote de câmera de mais registro (`0.1-41+quedas1`) do roteiro da #429, com o que as frentes entregaram até a data (nenhuma, hoje). Responde "o app aceita o que o Nova entrega hoje".
- **Rodada B, só depois de entregues as frentes que mudam o arquivo (F1, F2, F3, F6; #433, #434, #435, #438)**: repete só os envios I1 a I6 (nova mídia, mesmos desenhos). Responde "o que corrigimos muda a reação". Precisa de **nova autorização do dono**; este plano não a pede.

Na rodada B os envios reais R1 a R6 não se repetem: o controle da rodada A continua valendo, a menos que o dono peça o contrário.

## Calendário da rodada A

| Dia | O que acontece |
|---|---|
| 0 (sem publicar) | confirmar o login de cada app na tela de início, sem abrir perfil; conferir a arte; sessão de preparo da #429 (guardar o pacote anterior); ver as telas de envio e anotar rótulos e opções de visibilidade, sem enviar. O "antes do envio" abaixo já é medido aqui |
| 1 | envios R1 a R6, câmera real, com 1 hora ou mais entre cada um no mesmo app. Leituras de 0 min, 1 h e 24 h em cada envio |
| 2 | **só se a conta não reagiu**: instalar o pacote de mais registro, ligar a injeção, enviar I1 a I6; ao fim, restaurar o pacote anterior e conferir o `diff` |
| 3 | apagar a mídia dos envios R1 a R6 |
| 4 | apagar a mídia dos envios I1 a I6 |
| 5 a 9 | acompanhamento sem injeção (pacote anterior) |

O acompanhamento corre **7 dias depois do último envio com injeção** (dias 2 a 9), com uma leitura por dia nos dias 3, 4, 5, 7 e 9 e uma a mais em qualquer dia em que o aparelho mostrar uma notificação do app.

## O que se observa

**Antes do envio (parte que não publica, dia 0 e em cada envio)**: o app deixa chegar à tela de envio com a mídia injetada (sim ou não); se mostra rótulo, aviso, sugestão de edição ou pergunta sobre a origem; o tamanho e a duração que ele oferece; para o TikTok, o arquivo na pasta de rascunhos (copiado para o Mac e medido com as ferramentas da #429: quadros por segundo, tamanho, etiquetas de cor) comparado com o do envio real.

**Logo depois do envio (0 min, 1 h e 24 h)**: o envio conclui ou dá erro (texto exato); tempo até aparecer como publicado; rótulos na mídia ("informações de IA", "editado", "conteúdo sintético" ou equivalente); mídia "em análise", "indisponível", "removida"; notificação do app; mensagem de infração ou aviso da comunidade.

**Nos dias seguintes (lidos na caixa de notificações do app e na tela de situação da conta, sem abrir perfil nem mudar configuração)**: aviso de violação; restrição de funções (publicar, curtir, comentar, "ação bloqueada"); pedido de verificação (selfie, vídeo, celular, confirmar que é a pessoa); desconexão forçada da sessão; aviso de "atividade incomum" ou "login suspeito"; e-mail ou mensagem do app **se aparecer no próprio app** (o e-mail da conta não é lido); mídia removida ou escondida depois.

**O que não se observa**: alcance, curtidas, visualizações. Como tudo é privado, o alcance é zero por construção e não diz nada. Se o dono quiser medir "alcance zerado", precisa abrir mão do privado (decisão fora deste plano).

Cada leitura vira uma linha numa das duas tabelas finais, com os valores fixos abaixo, mais o texto exato da tela quando houver sinal.

| Resultado do envio | Quando se usa |
|---|---|
| aceita | concluiu, sem rótulo, sem aviso |
| aceita e marcada | concluiu, com rótulo ou aviso (anotar o texto) |
| recusada | o app não deixou enviar (anotar o texto) |
| não gravou | o Nova ou o app não produziu a mídia; não conta como recusa do app |
| removida depois | publicou e a mídia sumiu ou foi escondida |

## Tabela por app e por tipo (a preencher na rodada A)

| App | Tipo | Câmera real | Injeção | Sinal observado |
|---|---|---|---|---|
| Instagram | foto | | | |
| Instagram | vídeo | | | |
| Instagram | story | | | |
| TikTok | foto | | | |
| TikTok | vídeo | | | |
| TikTok | story | | | |

## Acompanhamento da conta de teste (a preencher)

| Dia | Instagram: o que mudou | TikTok: o que mudou |
|---|---|---|
| 3 | | |
| 4 | | |
| 5 | | |
| 7 | | |
| 9 | | |

## De marcação a ticket

Cada marcação, recusa ou aviso vira um ticket filho da #427, apontando a frente que o causa, e o texto exato do app vai no ticket (sem nome de conta):

| Sinal | Frente e ticket |
|---|---|
| tamanho, formato de pixel, rotação, espelho ou corte da imagem | F6, #438 |
| campos de exposição, lente ou `MakerNote` ausentes na foto; modelo de lente | F2, #434 |
| ritmo do vídeo | F1, #433 |
| etiquetas de cor e trilha de metadados do vídeo | F3, #435 |
| atraso do som, silêncio digital | F4, #436 e F7, #439 |
| local incoerente com o país da saída da proxy | F5, #437 |
| imagem que não reage a luz, foco ou troca | F8, #440 |
| estado térmico que não sobe com a câmera ligada | #462 |
| queda ou congelamento da câmera | #428 a #432 |

Marcação que não cabe numa frente existente vira ticket filho da #427 sem frente e o dono decide o destino.

## Limites desta escolha

- **Privado esconde o alcance.** O plano mede aceite, marca, aviso e verificação; não mede o efeito sobre o alcance.
- **Duas contas, um aparelho, uma semana.** Um resultado "aceita" vale para estas contas, nesta semana; não é garantia sobre outras contas nem sobre a política dos apps depois.
- **A injeção de hoje é a de antes das frentes.** A rodada B é a que diz se as correções mudam a reação.
- **O controle real e a injeção usam a mesma conta e o mesmo aparelho**, em dias seguidos; uma reação do dia 2 pode ter a ver com o ritmo de envios, e não só com a origem. A regra 5 e o intervalo da regra 8 reduzem isso, mas não o eliminam.
- **Uma regra de parada interrompe a tabela**: se a conta reagir no dia 1, não há envio com injeção, e o resultado é que o app reagiu ao controle.

## O que o dono precisa decidir

1. Autorizar os 12 envios da rodada A como estão na tabela, nas duas contas que já estão logadas.
2. Aceitar 48 h no ar (24 h nos stories) e a mídia apagada nos dias 3 e 4, ou escolher outro tempo.
3. Dizer se a publicação comum do Instagram pode ficar de fora quando não houver visibilidade só para o dono, ou se ele prefere tornar a conta de teste privada.
4. Dizer se o acompanhamento de 7 dias depois do último envio é suficiente.
