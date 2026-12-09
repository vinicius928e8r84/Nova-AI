# Nomes novos para o app e conflitos

Pesquisa do ticket [Pesquisa: nomes novos para o app e conflitos](https://github.com/vinicius928e8r84/Nova-AI/issues/508), do mapa [Mini rebranding: nome novo, abertura e painel principal — o mapa até a spec](https://github.com/vinicius928e8r84/Nova-AI/issues/506). Alimenta a decisão do dono no ticket [#510](https://github.com/vinicius928e8r84/Nova-AI/issues/510).

Todas as consultas foram feitas em 09/12/2026, entre 12h e 13h (horário de Brasília), só em fontes públicas, sem conta e sem registrar nada. A pesquisa não muda código.

## A resposta em poucas linhas

São oito nomes, todos inventados. Nenhum tem app com o mesmo nome na App Store (Brasil e EUA) nem na Google Play (Brasil), e nenhum tem marca em vigor no INPI nas classes que importam a um app de vídeo: 09, 35, 38, 41 e 42.

- **Livres em tudo o que dá para conferir sem conta**: **Diafrago** e **Obturela**. Têm `.com` e `.app` livres e o handle livre no Instagram, no X e no YouTube.
- **Com `.com` e `.app` livres e um handle ocupado**: **Cenaluz**, **Encenario** e **Takeluz**.
- **Só com o `.app` livre**: **Quadrela**, **Lentivo** e **Camova**. O `.com` desses três já tem dono.

Uma palavra curta e comum (Quadro, Tomada, Lente, Revela) não tem `.com` livre. Dos 100 nomes testados, só 14 tinham o `.com` livre, e nenhum deles tem menos de 7 letras. O `.app` é bem mais fácil de achar.

## Os oito nomes

| Nome | Motivo (1 linha) | `.com` | `.app` | Instagram | X | YouTube | App Store BR/US | Google Play BR | INPI |
|---|---|---|---|---|---|---|---|---|---|
| **Diafrago** | De *diafragma*, a peça da lente que controla a luz: é câmera, soa forte e não lembra assistente. | livre | livre | livre (provável) | livre | livre | nenhum | nenhum | nada |
| **Obturela** | De *obturador*, o “clique” da câmera, com final leve; não existe em lugar nenhum. | livre | livre | livre (provável) | livre | livre | nenhum | nenhum | nada |
| **Cenaluz** | *Cena* + *luz*: o vídeo que a IA cria e a imagem que a câmera capta. | livre | livre | ocupado | livre | livre | nenhum | nenhum | 1 marca “CL CENALUZ”, classe 35, de uma microempresa (ver abaixo) |
| **Encenario** | *Encenar* + *cenário*: diz “montar uma cena” em português, sem inglês. | livre | livre | ocupado | livre | livre | nenhum | nenhum | nada |
| **Takeluz** | *Take* (a tomada de gravação) + *luz*; mistura o termo de set com o português. | livre | livre | livre (provável) | ocupado (@TakeLuz) | livre | nenhum | nenhum | nada |
| **Quadrela** | De *quadro*, o frame do vídeo; curto e com cara de marca. | ocupado | livre | ocupado | livre | livre | nenhum | nenhum | nada |
| **Lentivo** | *Lente* + *vivo*: a câmera ao vivo do iPhone. | ocupado | livre | livre (provável) | ocupado | ocupado | nenhum | nenhum | nada |
| **Camova** | *Câmera* + *nova*: o mais curto da lista, e guarda um eco do nome antigo. | ocupado | livre | ocupado | ocupado | ocupado | nenhum | nenhum | 1 pedido “CAMOVA”, classe 25 (roupas), aguardando exame |

O “nenhum” das lojas quer dizer que a busca pelo nome não trouxe app com essa palavra no título (App Store) nem no identificador do pacote (Google Play).

### Os riscos de cada um

- **Cenaluz**: o INPI tem a marca “CL CENALUZ” em vigor (processo 910307962, depositada em 23/11/2015, classe NCL(10) 35, de SL DE MATOS TEIXEIRA-ME). A classe 35 é comércio e publicidade, não software nem vídeo. O risco é baixo, mas existe: quem for registrar o nome nas classes 09 e 42 pode receber oposição. O handle do Instagram já tem dono.
- **Camova**: o pedido “CAMOVA” no INPI é de uma loja de roupas, na classe 25. Não conflita com software. Todos os handles abertos e o `.com` estão ocupados, então a marca nas redes teria de ser algo como “camova.app”.
- **Takeluz**: mistura inglês e português. Se o dono quiser um nome todo em português, sai da lista.
- **Lentivo**: soa parecido com *lentivírus*, o termo de biologia. Não há marca nem app com esse nome, mas a associação pode aparecer.
- **Encenario**: tem 9 letras, é o mais longo da lista. Sem acento, porque domínio e handle não aceitam “ê”.

## Como cada coisa foi conferida

Cada linha da tabela saiu de um script que roda as consultas abaixo. Antes de confiar em cada fonte, rodei o script com um nome ocupado (`google`) e com um nome sem sentido (`zqxwvplm7`). Cada fonte deu “ocupado” no primeiro e “livre” no segundo.

| O quê | Fonte (pública, sem conta) | Como se lê |
|---|---|---|
| Domínio `.com` | RDAP da Verisign, que é o registro do `.com`: `https://rdap.verisign.com/com/v1/domain/<nome>.com` | 200 = registrado, 404 = livre |
| Domínio `.app` | RDAP do Google Registry, que é o registro do `.app`: `https://pubapi.registry.google/rdap/domain/<nome>.app` | 200 = registrado, 404 = livre |
| Instagram | Página pública `https://www.instagram.com/<nome>/` | O título traz `(@nome)` quando o perfil existe. Sem login, a página do perfil inexistente devolve só “Instagram”. Por isso “livre” aqui quer dizer **provável**. |
| X | oEmbed público `https://publish.twitter.com/oembed?url=https://x.com/<nome>` | Devolve o JSON da linha do tempo quando a conta existe e 404 quando não existe. Conta suspensa ou desativada também dá 404. |
| YouTube | `https://www.youtube.com/@<nome>` | 200 = handle em uso, 404 = livre |
| App Store | API de busca da Apple, `https://itunes.apple.com/search?term=<nome>&entity=software&country=br` e `country=us` | Lista os apps com o nome como palavra no título |
| Google Play | Busca pública `https://play.google.com/store/search?q=<nome>&c=apps&gl=BR` | Lista os pacotes cujo identificador contém o nome |
| Marca no Brasil | Busca de marcas do INPI (pePI), `https://busca.inpi.gov.br/pePI/`, pesquisa “radical”, entrando sem login | Traz todo processo com o nome dentro. Contei os que não estão arquivados, extintos, indeferidos, anulados ou cancelados. Separei os das classes 09 (software), 35, 38, 41 e 42. |

### O que ficou sem conferir

- **TikTok**: sem login, a página de perfil devolve o mesmo esqueleto de 1.462 bytes para um handle que existe (`google`) e para um que não existe. Não dá para conferir sem conta.
- **Marca fora do Brasil (EUA, União Europeia e WIPO)**: o TMview da EUIPO recusou a consulta automática (“Request Rejected”). O buscador da USPTO e o Global Brand Database da WIPO exigem navegador com JavaScript. A ausência de “marca conhecida” fora do Brasil saiu da busca nas lojas e no registro de domínio, não de uma base de marcas. Antes de adotar o nome, vale uma busca manual na [WIPO Global Brand Database](https://branddb.wipo.int/) e na [USPTO](https://tmsearch.uspto.gov/).
- **Instagram livre** é provável, não certo (ver a tabela acima).
- **Domínio `.com.br`**: o ticket não pediu.

## Os descartados e por quê

Testei 100 nomes. Ficam aqui os que caíram por conflito, para ninguém propô-los de novo:

- **App de vídeo ou câmera com o mesmo nome**: Cinelo (“Cinelo Video Generator”), Lumvo (“Lumvo: Imagem e Vídeo com IA”), Cinavo (“Cinavo: AI Video Player”), VidAI (vários geradores de vídeo por IA), Lumera (“Lumera AI: Food Video Maker” e “Lumera Camera”), Obtura (“Obtura: Light Meter & Coach”), LumiCam, NovaCam, Revela (“Revela Câmera Vintage”), Framo, Focai (“FOCAI: AI Photo Guide”), Fotograma.
- **Marca conhecida**: Lumera, que é marca da Carl Zeiss Meditec em vigor no INPI, na classe 09. Também ficaram de fora, sem chegar ao script, Vistara (companhia aérea), Filmora (editor de vídeo da Wondershare) e Lumo (produto da Proton).
- **Palavra comum, com `.com`, `.app` e handles todos ocupados**: Quadro, Tomada, Retrato, Visto, Tomo, Bobina, Lanterna, Rodagem, Kadro, Kinora, Plania.
- **Inventados, mas com `.com`, `.app` e os handles já tomados**: Lentra, Cenova, Zoetro, Encena, Gravo, Cenar, Ocelo, Fenaki, Rodara, Lentis, Cenaro, Tomari.
- **Cenapix**: tem `.com` e `.app` livres, mas lembra o Pix, o pagamento do Banco Central.
- **Cenalume**: tem `.com` e `.app` livres, mas é quase igual a Cenaluz. Fica como reserva se Cenaluz cair.
- **Reservas com `.com` e `.app` livres**, se a lista precisar de mais: Quadraluz, Lentela, Diafrela, Camerela, Tomaluz e Focoluz. Tomaluz e Focoluz têm o X ocupado. O X de Camerela ficou sem resposta (erro 500). Encenar tem o `.com` livre e o X ocupado, e perde para Encenario.
