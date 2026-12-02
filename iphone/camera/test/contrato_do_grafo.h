@interface FalsoGrafo : NSObject
@property (nonatomic, strong) id applicationID;
@property (nonatomic) BOOL aceitaNos;
@property (nonatomic, strong) NSMutableArray *nos;
@end

@implementation FalsoGrafo
- (instancetype)init {
    self = [super init];
    _aceitaNos = YES;
    _nos = [NSMutableArray array];
    return self;
}
- (BOOL)addNode:(id)no error:(id *)erro {
    if (_aceitaNos) [_nos addObject:no];
    return _aceitaNos;
}
@end

@interface FalsaSaida : NSObject
@property (nonatomic, strong) id node;
@property (nonatomic, strong) id liveFormat;
@property (nonatomic, strong) id format;
@property (nonatomic, strong) NSArray *specifiedAttachedMediaKeys;
@end

@implementation FalsaSaida
@end

@interface FalsaEntrada : NSObject
@property (nonatomic, strong) id node;
@end

@implementation FalsaEntrada
@end

@interface FalsoFisico : NSObject
@property (nonatomic, strong) id videoCaptureOutput;
@property (nonatomic, strong) id stillImageOutput;
@property (nonatomic, strong) id detectedObjectsOutput;
@property (nonatomic, strong) id previewOutput;
@end

@implementation FalsoFisico
@end

@interface Cena : NSObject
@property (nonatomic, strong) FalsoGrafo *grafo;
@property (nonatomic, strong) id saida;
@property (nonatomic, strong) id entrada;
+ (Cena *)comSaida:(id)saida entrada:(id)entrada;
+ (Cena *)simples;
- (BOOL)ligar;
- (BOOL)chamouOriginalNaPosicao:(NSUInteger)posicao;
@end

static NSMutableArray<NSArray *> *chamadasAoOriginal;
static NSMutableArray<NSDictionary *> *nosCriados;
static NSArray *entradasDoFunil;
static BOOL retornoDoOriginal;
static BOOL originalLanca;
static BOOL lancaSoNaPrimeira;
static BOOL criacaoDeNoFalha;
static const char *const abiDoFunil = "@24@0:8i16I20";
static NSString *const seletorDaLigacao = @"connectOutput:toInput:pipelineStage:";

static NSArray *chamadaNaPosicao(NSUInteger posicao) {
    return posicao < chamadasAoOriginal.count ? chamadasAoOriginal[posicao] : nil;
}

static BOOL chamadaDoOriginal(NSUInteger posicao, id grafo, id saida, id entrada) {
    return [chamadaNaPosicao(posicao) isEqual:@[grafo, seletorDaLigacao, saida, entrada, @"etapa"]];
}

static BOOL originalDeTeste(id grafo, id saida, id entrada, id etapa) {
    [chamadasAoOriginal addObject:@[grafo, seletorDaLigacao, saida, entrada, etapa]];
    BOOL lancaAgora = originalLanca && (!lancaSoNaPrimeira || chamadasAoOriginal.count == 1);
    if (lancaAgora) @throw [NSException exceptionWithName:@"ExcecaoDeTeste" reason:@"teste" userInfo:nil];
    return retornoDoOriginal;
}

static void instalarOriginalDeTeste(void) {
    static IMP instalado;
    if (!instalado) instalado = imp_implementationWithBlock(^BOOL(id grafo, id saida, id entrada, id etapa) {
        return originalDeTeste(grafo, saida, entrada, etapa);
    });
    g_originalConnect = (BOOL (*)(id, SEL, id, id, id))instalado;
}

static Class classeNomeada(const char *nome) {
    Class classe = objc_getClass(nome);
    if (classe) return classe;
    classe = objc_allocateClassPair([NSObject class], nome, 0);
    objc_registerClassPair(classe);
    return classe;
}

static void definirMetodo(const char *classe, const char *seletor, const char *abi, id bloco) {
    class_replaceMethod(classeNomeada(classe), sel_registerName(seletor), imp_implementationWithBlock(bloco), abi);
}

static id registrarNo(id no, NSDictionary *registro) {
    if (criacaoDeNoFalha) return nil;
    [nosCriados addObject:registro];
    return no;
}

static void instalarNoDeProcessamento(void) {
    definirMetodo("BWDeferredProcessingSourceNode", "initWithPortTypes:attributes:colorSpaceProperties:", "@36@0:8@16@24i32",
        ^id(id esse, NSArray *portas, NSDictionary *atributos, int espaco) {
            return registrarNo(esse, @{@"classe": NSStringFromClass([esse class]), @"portas": portas, @"atributos": atributos, @"espaco": @(espaco)});
        });
    definirMetodo("BWDeferredProcessingSourceNode", "outputForPortType:", "@24@0:8@16", ^id(id esse, NSString *porta) {
        return [@"saida:" stringByAppendingString:porta];
    });
}

static void instalarNoDeMetadados(void) {
    definirMetodo("BWMetadataSourceNode", "initWithFormatDescription:clock:", "@32@0:8^{opaqueCMFormatDescription=}16^{OpaqueCMClock=}24",
        ^id(id esse, CMFormatDescriptionRef formato, CMClockRef relogio) {
            return registrarNo(esse, @{@"classe": NSStringFromClass([esse class]),
                @"tipo": @(CMFormatDescriptionGetMediaType(formato)), @"relogioDoHost": @(relogio == CMClockGetHostTimeClock())});
        });
    definirMetodo("BWMetadataSourceNode", "output", "@16@0:8", ^id(id esse) { return @"saida:metadados"; });
}

static void instalarFunil(const char *abiDoNoDoFunil) {
    definirMetodo("BWFunnelNode", "initWithNumberOfInputs:mediaType:", abiDoNoDoFunil, ^id(id esse, int entradas, unsigned tipo) {
        [nosCriados addObject:@{@"classe": NSStringFromClass([esse class]), @"entradas": @(entradas), @"tipo": @(tipo)}];
        return esse;
    });
    definirMetodo("BWFunnelNode", "inputs", "@16@0:8", ^id(id esse) { return entradasDoFunil; });
    definirMetodo("BWFunnelNode", "output", "@16@0:8", ^id(id esse) { return @"saida:funil"; });
}

static void instalarNosFalsos(const char *abiDoNoDoFunil) {
    instalarNoDeProcessamento();
    instalarNoDeMetadados();
    instalarFunil(abiDoNoDoFunil);
    classeNomeada("BWVideoCompressorNode");
}

static id formatoDeVideoDoGrafo(int largura, int altura) {
    CMVideoFormatDescriptionRef formato = NULL;
    CMVideoFormatDescriptionCreate(NULL, kCMVideoCodecType_JPEG, largura, altura, NULL, &formato);
    return CFBridgingRelease(formato);
}

static id formatoDeAudioDoGrafo(void) {
    AudioStreamBasicDescription descricao = {44100, kAudioFormatLinearPCM, kAudioFormatFlagIsSignedInteger, 2, 1, 2, 1, 16, 0};
    CMAudioFormatDescriptionRef formato = NULL;
    CMAudioFormatDescriptionCreate(NULL, &descricao, 0, NULL, 0, NULL, NULL, &formato);
    return CFBridgingRelease(formato);
}

static void zerarEstadoDaPonte(void) {
    g_lock = [NSRecursiveLock new];
    g_contexts = [NSMutableDictionary new];
    g_redirectedGraphs = [NSMutableSet new];
    g_graphClasses = [NSMutableSet new];
    g_observedAppIDs = [NSMutableSet new];
    g_allowedAppIDs = [NSSet setWithObject:@"teste.camera"];
    g_enabled = YES;
    g_continuous = YES;
    g_faulted = NO;
    g_grafosComFalha = [NSMutableSet new];
    g_faultsCleared = 0;
    g_grafosEsquecidos = nil;
    g_lastCommitError = nil;
    g_fisicosDevolvidos = nil;
    g_graphsReleased = 0;
    g_expires = 0;
    g_directRecording = NO;
    g_redirected = 0;
    g_contextLimitHits = 0;
    g_startHookDispatchMisses = 0;
    g_recordConnections = 0;
    g_physicalClass = [FalsoFisico class];
}

static void prepararGrafoDeTeste(void) {
    zerarEstadoDaPonte();
    instalarOriginalDeTeste();
    chamadasAoOriginal = [NSMutableArray array];
    nosCriados = [NSMutableArray array];
    entradasDoFunil = @[@"entrada0", @"entrada1"];
    retornoDoOriginal = YES;
    originalLanca = NO;
    lancaSoNaPrimeira = NO;
    criacaoDeNoFalha = NO;
}

static FalsoGrafo *novoGrafo(void) {
    FalsoGrafo *grafo = [FalsoGrafo new];
    grafo.applicationID = @"teste.camera";
    return grafo;
}

static FalsoFisico *novoFisico(id formatoAoVivo, id formato) {
    FalsoFisico *fisico = [FalsoFisico new];
    NSArray *saidas = @[[FalsaSaida new], [FalsaSaida new], [FalsaSaida new], [FalsaSaida new]];
    for (FalsaSaida *saida in saidas) {
        saida.node = fisico;
        saida.liveFormat = formatoAoVivo;
        saida.format = formato;
    }
    fisico.videoCaptureOutput = saidas[0];
    fisico.stillImageOutput = saidas[1];
    fisico.detectedObjectsOutput = saidas[2];
    fisico.previewOutput = saidas[3];
    return fisico;
}

static FalsaEntrada *novaEntrada(id no) {
    FalsaEntrada *entrada = [FalsaEntrada new];
    entrada.node = no;
    return entrada;
}

static BOOL ligarNoGrafo(FalsoGrafo *grafo, id saida, id entrada) {
    return redirectedConnect(grafo, sel_registerName("connectOutput:toInput:pipelineStage:"), saida, entrada, @"etapa");
}

@implementation Cena
+ (Cena *)comSaida:(id)saida entrada:(id)entrada {
    Cena *cena = [Cena new];
    cena.grafo = novoGrafo();
    cena.saida = saida;
    cena.entrada = entrada;
    return cena;
}
+ (Cena *)simples {
    return [Cena comSaida:[FalsaSaida new] entrada:novaEntrada(nil)];
}
- (BOOL)ligar {
    return ligarNoGrafo(self.grafo, self.saida, self.entrada);
}
- (BOOL)chamouOriginalNaPosicao:(NSUInteger)posicao {
    return chamadaDoOriginal(posicao, self.grafo, self.saida, self.entrada);
}
@end

static NSValue *chaveDe(id objeto) {
    return [NSValue valueWithPointer:(__bridge const void *)objeto];
}

static OBSBridgeContext *contextoDe(FalsoFisico *fisico) {
    return g_contexts[chaveDe(fisico)];
}

static NSDictionary *atributosDoVideo(int largura, int altura, OSType formatoDePixel) {
    return @{(id)kCVPixelBufferWidthKey: @(largura), (id)kCVPixelBufferHeightKey: @(altura),
        (id)kCVPixelBufferPixelFormatTypeKey: @(formatoDePixel)};
}

static NSDictionary *noCriadoNaPosicao(NSUInteger posicao) {
    return posicao < nosCriados.count ? nosCriados[posicao] : nil;
}

static BOOL fonteCriadaNaPosicao(NSUInteger posicao, NSString *porta, NSDictionary *atributos) {
    NSDictionary *esperado = @{@"classe": @"OBSBridgeSoftwareSource", @"portas": @[porta], @"atributos": atributos, @"espaco": @3};
    return [noCriadoNaPosicao(posicao) isEqual:esperado];
}

static FalsoFisico *fisicoLigadoPeloVideo(FalsoGrafo *grafo, id formatoAoVivo, id formato) {
    FalsoFisico *fisico = novoFisico(formatoAoVivo, formato);
    ligarNoGrafo(grafo, fisico.videoCaptureOutput, novaEntrada(nil));
    return fisico;
}

static void conferirTamanhoDoVideo(NSString *nome, FalsoFisico *fisico, NSUInteger largura, NSUInteger altura) {
    conferir([nome stringByAppendingString:@": largura"], contextoDe(fisico).videoWidth == largura, YES);
    conferir([nome stringByAppendingString:@": altura"], contextoDe(fisico).videoHeight == altura, YES);
}

static void pararGrafoDeTeste(FalsoGrafo *grafo);

static void concessaoSemOriginal(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena simples];
    g_originalConnect = NULL;
    conferir(@"grafo: sem o original, recusa", [cena ligar], NO);
    conferir(@"grafo: sem o original, não chama ninguém", chamadasAoOriginal.count == 0, YES);
}

static void concessaoDesligada(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena simples];
    g_enabled = NO;
    conferir(@"grafo: concessão desligada devolve o retorno do original (sim)", [cena ligar], YES);
    retornoDoOriginal = NO;
    conferir(@"grafo: concessão desligada devolve o retorno do original (não)", [cena ligar], NO);
    conferir(@"grafo: concessão desligada repassa os cinco argumentos na primeira chamada", [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"grafo: concessão desligada repassa os cinco argumentos na segunda chamada", [cena chamouOriginalNaPosicao:1], YES);
    conferir(@"grafo: concessão desligada anota o aplicativo observado", [g_observedAppIDs isEqualToSet:[NSSet setWithObject:@"teste.camera"]], YES);
    conferir(@"grafo: concessão desligada não cria contexto", g_contexts.count == 0, YES);
    conferir(@"grafo: concessão desligada não marca grafo redirecionado", g_redirectedGraphs.count == 0, YES);
}

static void concessaoComFalhaEPedidoVigente(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena simples];
    g_faulted = YES;
    g_continuous = NO;
    g_expires = [[NSDate date] timeIntervalSince1970] + 60;
    conferir(@"grafo: concessão com falha e pedido vigente de aplicativo permitido repassa ao original", [cena ligar], YES);
    conferir(@"grafo: concessão com falha e pedido vigente repassa os argumentos", [cena chamouOriginalNaPosicao:0], YES);
    g_allowedAppIDs = [NSSet set];
    conferir(@"grafo: concessão com falha e aplicativo fora da lista repassa ao original", [cena ligar], YES);
    conferir(@"grafo: concessão com falha repassa os argumentos", [cena chamouOriginalNaPosicao:1], YES);
}

static void grafoJaRedirecionadoSemConcessao(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena simples];
    g_enabled = NO;
    [g_redirectedGraphs addObject:chaveDe(cena.grafo)];
    conferir(@"grafo: grafo já redirecionado sem concessão repassa ao original", [cena ligar], YES);
    conferir(@"grafo: grafo já redirecionado sem concessão repassa os argumentos", [cena chamouOriginalNaPosicao:0], YES);
}

static void fisicoDeGrafoRedirecionadoSemConcessao(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, nil, nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    g_enabled = NO;
    conferir(@"grafo: foto do físico sem concessão liga", ligarNoGrafo(grafo, fisico.stillImageOutput, entrada), YES);
    conferir(@"grafo: foto do físico sem concessão liga a saída real", chamadaDoOriginal(1, grafo, fisico.stillImageOutput, entrada), YES);
    conferir(@"grafo: físico ligado pela saída real deixa de ser suprimido", fisicoDevolvido(fisico), YES);
    FalsaSaida *semPapel = [FalsaSaida new];
    semPapel.node = novoFisico(nil, nil);
    ligarNoGrafo(grafo, semPapel, novaEntrada(nil));
    conferir(@"grafo: saída sem papel sem concessão não devolve o físico", fisicoDevolvido(semPapel.node), NO);
    pararGrafoDeTeste(grafo);
    conferir(@"grafo: soltar o grafo esquece o físico devolvido", fisicoDevolvido(fisico), NO);
}

static void aplicativoForaDaLista(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena simples];
    g_allowedAppIDs = [NSSet setWithObject:@"outro.app"];
    conferir(@"grafo: aplicativo fora da lista repassa ao original", [cena ligar], YES);
    conferir(@"grafo: aplicativo fora da lista repassa os argumentos", [cena chamouOriginalNaPosicao:0], YES);
    [g_redirectedGraphs addObject:chaveDe(cena.grafo)];
    conferir(@"grafo: aplicativo fora da lista em grafo já redirecionado repassa ao original", [cena ligar], YES);
    conferir(@"grafo: aplicativo fora da lista em grafo já redirecionado chama o original", chamadasAoOriginal.count == 2, YES);
}

static void aplicativosObservados(void) {
    prepararGrafoDeTeste();
    for (int i = 0; i < 32; i++) [g_observedAppIDs addObject:[NSString stringWithFormat:@"app%d", i]];
    [[Cena simples] ligar];
    conferir(@"grafo: guarda no máximo 32 aplicativos observados", g_observedAppIDs.count == 32, YES);
    conferir(@"grafo: o trigésimo terceiro aplicativo não entra", [g_observedAppIDs containsObject:@"teste.camera"], NO);
    prepararGrafoDeTeste();
    Cena *cena = [Cena simples];
    cena.grafo.applicationID = @42;
    [cena ligar];
    conferir(@"grafo: identificador que não é texto não entra nos observados", g_observedAppIDs.count == 0, YES);
}

static void destinoQueNaoEFisico(void) {
    prepararGrafoDeTeste();
    FalsaSaida *saida = [FalsaSaida new];
    saida.node = [NSObject new];
    Cena *cena = [Cena comSaida:saida entrada:novaEntrada(nil)];
    conferir(@"grafo: saída de nó que não é o físico repassa ao original", [cena ligar], YES);
    conferir(@"grafo: saída de nó que não é o físico repassa os argumentos", [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"grafo: saída de nó que não é o físico não cria contexto", g_contexts.count == 0, YES);
    conferir(@"grafo: saída de nó que não é o físico não conta redirecionamento", g_redirected == 0, YES);
    conferir(@"grafo: saída de nó que não é o físico não marca grafo redirecionado", g_redirectedGraphs.count == 0, YES);
    saida.node = nil;
    conferir(@"grafo: saída sem nó repassa ao original", [cena ligar], YES);
    conferir(@"grafo: saída sem nó chama o original de novo", chamadasAoOriginal.count == 2, YES);
}

static void compressorComGravacaoDiretaDesligada(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena comSaida:[FalsaSaida new] entrada:novaEntrada([objc_getClass("BWVideoCompressorNode") new])];
    [g_redirectedGraphs addObject:chaveDe(cena.grafo)];
    conferir(@"grafo: compressor com a gravação direta desligada segue o caminho comum", [cena ligar], YES);
    conferir(@"grafo: compressor com a gravação direta desligada chama o original uma vez", chamadasAoOriginal.count == 1, YES);
    conferir(@"grafo: compressor com a gravação direta desligada não cria nó", nosCriados.count == 0, YES);
}

static void videoCriaFonteELiga(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(formatoDeVideoDoGrafo(1920, 1080), nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: vídeo liga", ligarNoGrafo(grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: vídeo cria uma fonte", nosCriados.count == 1, YES);
    conferir(@"grafo: vídeo cria a fonte com o tamanho do formato ao vivo",
        fonteCriadaNaPosicao(0, @"OBSBridgeVideo", atributosDoVideo(1920, 1080, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)), YES);
    conferir(@"grafo: vídeo põe a fonte no grafo", grafo.nos.count == 1, YES);
    conferir(@"grafo: vídeo liga a saída da fonte no lugar da física", chamadaDoOriginal(0, grafo, @"saida:OBSBridgeVideo", entrada), YES);
}

static void videoMarcaOContexto(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, formatoDeVideoDoGrafo(1920, 1080), nil);
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"grafo: vídeo marca o vídeo como ligado", contexto.videoConnected, YES);
    conferir(@"grafo: vídeo não marca a foto", contexto.stillConnected, NO);
    conferir(@"grafo: vídeo não marca os metadados", contexto.metadataConnected, NO);
    conferir(@"grafo: vídeo guarda o grafo", contexto.graph == grafo, YES);
    conferir(@"grafo: vídeo guarda o físico", contexto.physical == fisico, YES);
    conferir(@"grafo: primeiro contexto do grafo é a fonte mestre", contexto.masterSource, YES);
    conferirTamanhoDoVideo(@"grafo: vídeo guarda o tamanho", fisico, 1920, 1080);
}

static void videoContaORedirecionamento(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    fisicoLigadoPeloVideo(grafo, nil, nil);
    conferir(@"grafo: vídeo conta o redirecionamento", g_redirected == 1, YES);
    conferir(@"grafo: vídeo guarda a classe do grafo", [g_graphClasses isEqualToSet:[NSSet setWithObject:@"FalsoGrafo"]], YES);
    conferir(@"grafo: vídeo conta a falta do gancho de início", g_startHookDispatchMisses == 1, YES);
    conferir(@"grafo: vídeo marca o grafo como redirecionado", [g_redirectedGraphs containsObject:chaveDe(grafo)], YES);
    conferir(@"grafo: vídeo não marca falha", g_faulted, NO);
}

static void videoReaproveitaAFonte(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, nil, nil);
    ligarNoGrafo(grafo, fisico.videoCaptureOutput, novaEntrada(nil));
    conferir(@"grafo: segunda ligação do vídeo reaproveita a fonte", nosCriados.count == 1, YES);
    conferir(@"grafo: segunda ligação do vídeo não põe outro nó no grafo", grafo.nos.count == 1, YES);
    conferir(@"grafo: segunda ligação do vídeo chama o original", chamadasAoOriginal.count == 2, YES);
    conferir(@"grafo: segunda ligação do vídeo conta o redirecionamento", g_redirected == 2, YES);
    conferir(@"grafo: segunda ligação do vídeo reaproveita o contexto", g_contexts.count == 1, YES);
}

static void grafoComGanchoDeInicio(void) {
    prepararGrafoDeTeste();
    Class comGancho = objc_allocateClassPair([FalsoGrafo class], "FalsoGrafoComGancho", 0);
    class_addMethod(comGancho, sel_registerName("start:"), (IMP)bridgeGraphStart, "B24@0:8^@16");
    objc_registerClassPair(comGancho);
    FalsoGrafo *grafo = [comGancho new];
    grafo.applicationID = @"teste.camera";
    fisicoLigadoPeloVideo(grafo, nil, nil);
    conferir(@"grafo: grafo com o gancho de início instalado não conta falta", g_startHookDispatchMisses == 0, YES);
    conferir(@"grafo: grafo com o gancho de início guarda a classe", [g_graphClasses containsObject:@"FalsoGrafoComGancho"], YES);
}

static void tamanhoDoVideoLimites(void) {
    int casos[][4] = {{320, 240, 320, 240}, {4096, 4096, 4096, 4096}, {319, 240, 1584, 1188}, {320, 239, 1584, 1188},
        {4097, 1080, 1584, 1188}, {1920, 4097, 1584, 1188}};
    for (size_t i = 0; i < sizeof(casos) / sizeof(casos[0]); i++) {
        prepararGrafoDeTeste();
        FalsoFisico *fisico = fisicoLigadoPeloVideo(novoGrafo(), formatoDeVideoDoGrafo(casos[i][0], casos[i][1]), nil);
        NSString *nome = [NSString stringWithFormat:@"grafo: tamanho %dx%d vira %dx%d", casos[i][0], casos[i][1], casos[i][2], casos[i][3]];
        conferirTamanhoDoVideo(nome, fisico, casos[i][2], casos[i][3]);
    }
}

static void tamanhoDoVideoSemFormato(void) {
    prepararGrafoDeTeste();
    conferirTamanhoDoVideo(@"grafo: sem formato usa 1584x1188", fisicoLigadoPeloVideo(novoGrafo(), nil, nil), 1584, 1188);
    prepararGrafoDeTeste();
    conferirTamanhoDoVideo(@"grafo: sem formato ao vivo usa o formato da saída",
        fisicoLigadoPeloVideo(novoGrafo(), nil, formatoDeVideoDoGrafo(1280, 720)), 1280, 720);
    prepararGrafoDeTeste();
    conferirTamanhoDoVideo(@"grafo: formato que não é de vídeo usa 1584x1188",
        fisicoLigadoPeloVideo(novoGrafo(), formatoDeAudioDoGrafo(), nil), 1584, 1188);
}

static void fotoCriaFonteELiga(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(formatoDeVideoDoGrafo(1920, 1080), nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: foto liga", ligarNoGrafo(grafo, fisico.stillImageOutput, entrada), YES);
    conferir(@"grafo: foto cria a fonte de 4032x3024",
        fonteCriadaNaPosicao(0, @"OBSBridgeStill", atributosDoVideo(4032, 3024, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)), YES);
    conferir(@"grafo: foto liga a saída da fonte", chamadaDoOriginal(0, grafo, @"saida:OBSBridgeStill", entrada), YES);
    ligarNoGrafo(grafo, fisico.stillImageOutput, entrada);
    conferir(@"grafo: segunda ligação da foto reaproveita a fonte", nosCriados.count == 1, YES);
    conferir(@"grafo: segunda ligação da foto não põe outro nó no grafo", grafo.nos.count == 1, YES);
}

static void fotoMarcaOContexto(void) {
    prepararGrafoDeTeste();
    FalsoFisico *fisico = novoFisico(nil, nil);
    ligarNoGrafo(novoGrafo(), fisico.stillImageOutput, novaEntrada(nil));
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"grafo: foto marca a foto como ligada", contexto.stillConnected, YES);
    conferir(@"grafo: foto não marca o vídeo", contexto.videoConnected, NO);
    conferir(@"grafo: foto não marca os metadados", contexto.metadataConnected, NO);
    conferir(@"grafo: foto guarda a fonte da foto", contexto.stillSource != nil, YES);
    conferir(@"grafo: foto não cria a fonte do vídeo", contexto.videoSource == nil, YES);
    conferir(@"grafo: foto conta o redirecionamento", g_redirected == 1, YES);
}

static void metadadosCriamOLigamONo(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: metadados ligam", ligarNoGrafo(grafo, fisico.detectedObjectsOutput, entrada), YES);
    NSDictionary *no = noCriadoNaPosicao(0);
    conferir(@"grafo: metadados criam o nó de metadados", [no[@"classe"] isEqual:@"BWMetadataSourceNode"], YES);
    conferir(@"grafo: metadados criam o nó com formato de metadados", [no[@"tipo"] isEqual:@(kCMMediaType_Metadata)], YES);
    conferir(@"grafo: metadados criam o nó com o relógio do host", [no[@"relogioDoHost"] isEqual:@YES], YES);
    conferir(@"grafo: metadados põem o nó no grafo", grafo.nos.count == 1, YES);
    conferir(@"grafo: metadados ligam a saída do nó", chamadaDoOriginal(0, grafo, @"saida:metadados", entrada), YES);
    ligarNoGrafo(grafo, fisico.detectedObjectsOutput, entrada);
    conferir(@"grafo: segunda ligação dos metadados reaproveita o nó", nosCriados.count == 1, YES);
}

static void metadadosMarcamOContexto(void) {
    prepararGrafoDeTeste();
    FalsoFisico *fisico = novoFisico(nil, nil);
    ligarNoGrafo(novoGrafo(), fisico.detectedObjectsOutput, novaEntrada(nil));
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"grafo: metadados marcam os metadados", contexto.metadataConnected, YES);
    conferir(@"grafo: metadados não marcam o vídeo", contexto.videoConnected, NO);
    conferir(@"grafo: metadados não marcam a foto", contexto.stillConnected, NO);
}

static Cena *cenaDaSaidaPreviewDaCameraLenta(void) {
    FalsaSaida *preview = [FalsaSaida new];
    preview.node = novoFisico(nil, nil);
    return [Cena comSaida:preview entrada:novaEntrada(nil)];
}

static void previaLigaPeloSubstitutoDoVideo(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: prévia liga", ligarNoGrafo(grafo, fisico.previewOutput, entrada), YES);
    conferir(@"grafo: prévia cria uma fonte de vídeo", fonteCriadaNaPosicao(0, @"OBSBridgeVideo", atributosDoVideo(1584, 1188, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)), YES);
    conferir(@"grafo: prévia liga a saída da fonte no lugar da física", chamadaDoOriginal(0, grafo, @"saida:OBSBridgeVideo", entrada), YES);
    conferir(@"grafo: prévia marca o vídeo como ligado", contextoDe(fisico).videoConnected, YES);
    conferir(@"grafo: prévia não marca falha", g_faulted, NO);
}

static void previaDepoisDoVideoLigaPelaSegundaFonte(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, nil, nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: prévia depois do vídeo liga", ligarNoGrafo(grafo, fisico.previewOutput, entrada), YES);
    conferir(@"grafo: prévia depois do vídeo não liga a saída real", chamadaDoOriginal(1, grafo, @"saida:OBSBridgeSecondImage", entrada), YES);
    conferir(@"grafo: prévia depois do vídeo cria a segunda fonte do mesmo tamanho", fonteCriadaNaPosicao(1, @"OBSBridgeSecondImage", atributosDoVideo(1584, 1188, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)), YES);
    conferir(@"grafo: prévia depois do vídeo marca a segunda imagem", contextoDe(fisico).secondImageConnected, YES);
    conferir(@"grafo: prévia depois do vídeo mantém o físico suprimido", fisicoDevolvido(fisico), NO);
    conferir(@"grafo: prévia depois do vídeo não marca falha", g_faulted, NO);
}

static void previaComProfundidadeLigaPeloFisicoReal(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsaSaida *previa = fisico.previewOutput;
    previa.specifiedAttachedMediaKeys = @[@"Depth"];
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"retrato: prévia com profundidade liga", ligarNoGrafo(grafo, previa, entrada), YES);
    conferir(@"retrato: prévia com profundidade liga a saída real", chamadaDoOriginal(0, grafo, previa, entrada), YES);
    conferir(@"retrato: prévia com profundidade não cria fonte", nosCriados.count == 0, YES);
    conferir(@"retrato: prévia com profundidade devolve o físico", fisicoDevolvido(fisico), YES);
    conferir(@"retrato: prévia com profundidade não marca falha", g_faulted, NO);
    FalsaEntrada *entradaDoVideo = novaEntrada(nil);
    conferir(@"retrato: o vídeo do físico devolvido segue o original", ligarNoGrafo(grafo, fisico.videoCaptureOutput, entradaDoVideo), YES);
    conferir(@"retrato: o vídeo do físico devolvido liga a saída real", chamadaDoOriginal(1, grafo, fisico.videoCaptureOutput, entradaDoVideo), YES);
}

static void saidaSemPapel(void) {
    prepararGrafoDeTeste();
    Cena *cena = cenaDaSaidaPreviewDaCameraLenta();
    conferir(@"grafo: saída que não tem papel repassa ao original", [cena ligar], YES);
    conferir(@"grafo: saída que não tem papel repassa os argumentos", [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"grafo: saída que não tem papel chama o original uma vez", chamadasAoOriginal.count == 1, YES);
    conferir(@"grafo: saída que não tem papel não marca falha", g_faulted, NO);
    conferir(@"grafo: saída que não tem papel não guarda grafo com falha", g_grafosComFalha.count == 0, YES);
    conferir(@"grafo: saída que não tem papel mantém a concessão", leaseValid(), YES);
    conferir(@"grafo: saída que não tem papel não cria contexto", g_contexts.count == 0, YES);
    conferir(@"grafo: saída que não tem papel não cria nó", nosCriados.count == 0, YES);
    conferir(@"grafo: saída que não tem papel não conta redirecionamento", g_redirected == 0, YES);
}

static void saidaSemPapelNaoDerrubaAInjecaoDoVideo(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = fisicoLigadoPeloVideo(grafo, nil, nil);
    FalsaSaida *preview = [FalsaSaida new];
    preview.node = fisico;
    conferir(@"camera lenta: a saída Preview repassa ao original", ligarNoGrafo(grafo, preview, novaEntrada(nil)), YES);
    conferir(@"camera lenta: a saída Preview não marca falha", g_faulted, NO);
    conferir(@"camera lenta: o vídeo continua injetado", contextoDe(fisico).videoConnected, YES);
    conferir(@"camera lenta: a concessão continua valendo", leaseValid(), YES);
    FalsoFisico *outro = fisicoLigadoPeloVideo(novoGrafo(), nil, nil);
    conferir(@"camera lenta: um grafo novo ainda é injetado", contextoDe(outro).videoConnected, YES);
}

static void originalQueRecusa(void) {
    prepararGrafoDeTeste();
    retornoDoOriginal = NO;
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsoGrafo *grafo = novoGrafo();
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: original que recusa devolve o não do caminho real", ligarNoGrafo(grafo, fisico.videoCaptureOutput, entrada), NO);
    conferir(@"grafo: original que recusa tenta a saída real", chamadaDoOriginal(1, grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: original que recusa devolve o físico", fisicoDevolvido(fisico), YES);
    conferir(@"grafo: original que recusa marca falha", g_faulted, YES);
    conferir(@"grafo: original que recusa deixa a ligação sem marca", contextoDe(fisico).videoConnected, NO);
    conferir(@"grafo: original que recusa não conta redirecionamento", g_redirected == 0, YES);
}

static void grafoQueNaoAceitaNos(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    grafo.aceitaNos = NO;
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: nó que o grafo não aceita liga a saída real", ligarNoGrafo(grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: nó que o grafo não aceita marca falha", g_faulted, YES);
    conferir(@"grafo: nó que o grafo não aceita chama o original só com a saída real", chamadasAoOriginal.count == 1 && chamadaDoOriginal(0, grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: nó que o grafo não aceita devolve o físico", fisicoDevolvido(fisico), YES);
}

static void fonteQueNaoNasce(void) {
    prepararGrafoDeTeste();
    criacaoDeNoFalha = YES;
    conferir(@"grafo: fonte que não nasce liga a saída real", ligarNoGrafo(novoGrafo(), novoFisico(nil, nil).stillImageOutput, novaEntrada(nil)), YES);
    conferir(@"grafo: fonte que não nasce marca falha", g_faulted, YES);
    conferir(@"grafo: fonte que não nasce chama o original uma vez", chamadasAoOriginal.count == 1, YES);
    prepararGrafoDeTeste();
    criacaoDeNoFalha = YES;
    conferir(@"grafo: nó de metadados que não nasce liga a saída real", ligarNoGrafo(novoGrafo(), novoFisico(nil, nil).detectedObjectsOutput, novaEntrada(nil)), YES);
    conferir(@"grafo: nó de metadados que não nasce marca falha", g_faulted, YES);
    conferir(@"grafo: nó de metadados que não nasce chama o original uma vez", chamadasAoOriginal.count == 1, YES);
}

static void excecaoDoOriginal(void) {
    prepararGrafoDeTeste();
    originalLanca = YES;
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    NSException *relancada = nil;
    @try { ligarNoGrafo(grafo, fisico.videoCaptureOutput, entrada); } @catch (NSException *excecao) { relancada = excecao; }
    conferir(@"grafo: exceção do substituto guarda o erro", [g_lastCommitError hasPrefix:@"connect ExcecaoDeTeste: teste"], YES);
    conferir(@"grafo: exceção do substituto marca falha", g_faulted, YES);
    conferir(@"grafo: exceção do substituto tenta a saída real", chamadaDoOriginal(1, grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: exceção do caminho real não é engolida", [relancada.name isEqual:@"ExcecaoDeTeste"], YES);
}

static void excecaoDoSubstitutoLigaOCaminhoReal(void) {
    prepararGrafoDeTeste();
    originalLanca = YES;
    retornoDoOriginal = YES;
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    lancaSoNaPrimeira = YES;
    conferir(@"grafo: exceção só no substituto liga a saída real", ligarNoGrafo(grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: exceção só no substituto chama a saída real depois", chamadaDoOriginal(1, grafo, fisico.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: exceção só no substituto devolve o físico", fisicoDevolvido(fisico), YES);
    lancaSoNaPrimeira = NO;
}

static void excecaoDoOriginalForaDoFisico(void) {
    prepararGrafoDeTeste();
    originalLanca = YES;
    FalsoGrafo *grafo = novoGrafo();
    FalsaSaida *saida = [FalsaSaida new];
    saida.node = [NSObject new];
    NSException *relancada = nil;
    @try { ligarNoGrafo(grafo, saida, novaEntrada(nil)); } @catch (NSException *excecao) { relancada = excecao; }
    conferir(@"grafo: exceção do original numa saída que a ponte não troca é relançada", [relancada.name isEqual:@"ExcecaoDeTeste"], YES);
    conferir(@"grafo: exceção do original numa saída que a ponte não troca não marca falha", g_faulted, NO);
    conferir(@"grafo: exceção do original numa saída que a ponte não troca não guarda erro", g_lastCommitError == nil, YES);
}

static void excecaoDoOriginalEmAplicativoDeFora(void) {
    prepararGrafoDeTeste();
    originalLanca = YES;
    g_allowedAppIDs = [NSSet setWithObject:@"outro.app"];
    FalsoGrafo *grafo = novoGrafo();
    FalsaSaida *saida = [FalsaSaida new];
    saida.node = [NSObject new];
    NSException *relancada = nil;
    @try { ligarNoGrafo(grafo, saida, novaEntrada(nil)); } @catch (NSException *excecao) { relancada = excecao; }
    conferir(@"grafo: exceção do original em aplicativo fora da lista é relançada", [relancada.name isEqual:@"ExcecaoDeTeste"], YES);
    conferir(@"grafo: exceção relançada não marca falha", g_faulted, NO);
}

static void limiteDeContextos(void) {
    prepararGrafoDeTeste();
    for (int i = 0; i < 4; i++) fisicoLigadoPeloVideo(novoGrafo(), nil, nil);
    conferir(@"grafo: quatro contextos entram", g_contexts.count == 4, YES);
    conferir(@"grafo: quatro contextos entram sem falha", g_faulted, NO);
    conferir(@"grafo: quatro contextos não contam limite", g_contextLimitHits == 0, YES);
    FalsoFisico *quinto = novoFisico(nil, nil);
    FalsoGrafo *grafoDoQuinto = novoGrafo();
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: o quinto contexto liga a saída real", ligarNoGrafo(grafoDoQuinto, quinto.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: o quinto contexto chama o original com a saída real", chamadaDoOriginal(4, grafoDoQuinto, quinto.videoCaptureOutput, entrada), YES);
    conferir(@"grafo: o quinto físico não é suprimido", fisicoDevolvido(quinto), YES);
    conferir(@"grafo: o quinto contexto conta o limite", g_contextLimitHits == 1, YES);
    conferir(@"grafo: o quinto contexto marca falha", g_faulted, YES);
    conferir(@"grafo: o quinto contexto não entra", contextoDe(quinto) == nil, YES);
    conferir(@"grafo: os quatro contextos ficam", g_contexts.count == 4, YES);
}

static void pararGrafoDeTeste(FalsoGrafo *grafo) {
    bridgeGraphStop(grafo, sel_registerName("stop:"), NULL);
}

static Cena *cenaDoOriginalQueRecusa(void) {
    retornoDoOriginal = NO;
    return [Cena comSaida:novoFisico(nil, nil).videoCaptureOutput entrada:novaEntrada(nil)];
}

static void marcaDeFalhaCuradaPeloGrafoSolto(void) {
    prepararGrafoDeTeste();
    Cena *cena = cenaDoOriginalQueRecusa();
    [cena ligar];
    retornoDoOriginal = YES;
    conferir(@"falha: original que recusa liga a marca", g_faulted, YES);
    conferir(@"falha: com a marca ligada a concessão recusa", leaseValid(), NO);
    conferir(@"falha: a marca guarda o grafo que falhou", g_grafosComFalha.count == 1, YES);
    pararGrafoDeTeste(cena.grafo);
    conferir(@"falha: soltar o grafo que falhou desliga a marca", g_faulted, NO);
    conferir(@"falha: depois de soltar a concessão volta", leaseValid(), YES);
    conferir(@"falha: nenhum grafo fica marcado", g_grafosComFalha.count == 0, YES);
    conferir(@"falha: a cura conta uma vez", g_faultsCleared == 1, YES);
    FalsoFisico *novo = fisicoLigadoPeloVideo(novoGrafo(), nil, nil);
    conferir(@"falha: depois da cura a injeção aceita um grafo novo", contextoDe(novo).videoConnected, YES);
    conferir(@"falha: depois da cura a marca segue desligada", g_faulted, NO);
}

static void grafoReligadoSaiDosEsquecidos(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    fisicoLigadoPeloVideo(grafo, nil, nil);
    pararGrafoDeTeste(grafo);
    conferir(@"esquecido: o grafo parado entra na lista dos esquecidos", [g_grafosEsquecidos containsObject:chaveDe(grafo)], YES);
    fisicoLigadoPeloVideo(grafo, nil, nil);
    conferir(@"esquecido: religar o mesmo grafo tira da lista dos esquecidos", [g_grafosEsquecidos containsObject:chaveDe(grafo)], NO);
    conferir(@"esquecido: o grafo religado volta ao mapa", [g_redirectedGraphs containsObject:chaveDe(grafo)], YES);
}

static void marcaDeFalhaContinuaEnquantoOGrafoVive(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *primeiro = novoGrafo();
    FalsoGrafo *segundo = novoGrafo();
    FalsoGrafo *semFalha = novoGrafo();
    fisicoLigadoPeloVideo(primeiro, nil, nil);
    fisicoLigadoPeloVideo(segundo, nil, nil);
    fisicoLigadoPeloVideo(semFalha, nil, nil);
    marcarFalhaDoGrafo(primeiro);
    marcarFalhaDoGrafo(segundo);
    marcarFalhaDoGrafo(segundo);
    conferir(@"falha: dois grafos com falha, o mesmo grafo conta uma vez", g_grafosComFalha.count == 2, YES);
    pararGrafoDeTeste(semFalha);
    conferir(@"falha: soltar um grafo sem falha não desliga a marca", g_faulted, YES);
    pararGrafoDeTeste(primeiro);
    conferir(@"falha: soltar só um dos dois mantém a marca", g_faulted && g_grafosComFalha.count == 1, YES);
    conferir(@"falha: enquanto a marca vale a concessão recusa", leaseValid(), NO);
    conferir(@"falha: enquanto a marca vale nada foi curado", g_faultsCleared == 0, YES);
    pararGrafoDeTeste(segundo);
    conferir(@"falha: soltar o último grafo com falha desliga a marca", g_faulted, NO);
    conferir(@"falha: a cura conta uma vez só", g_faultsCleared == 1, YES);
}

static void limiteDeContextosCuradoPeloQuintoGrafo(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *dosQuatro[4];
    for (int i = 0; i < 4; i++) {
        dosQuatro[i] = novoGrafo();
        fisicoLigadoPeloVideo(dosQuatro[i], nil, nil);
    }
    FalsoGrafo *quinto = novoGrafo();
    ligarNoGrafo(quinto, novoFisico(nil, nil).videoCaptureOutput, novaEntrada(nil));
    conferir(@"falha: o quinto contexto liga a marca", g_faulted && g_grafosComFalha.count == 1, YES);
    pararGrafoDeTeste(dosQuatro[0]);
    conferir(@"falha: soltar um dos quatro contextos não desliga a marca", g_faulted, YES);
    pararGrafoDeTeste(quinto);
    conferir(@"falha: soltar o quinto grafo desliga a marca", g_faulted, NO);
    conferir(@"falha: os três contextos restantes ficam", g_contexts.count == 3, YES);
}

static void marcaDeFalhaPeloOriginalQueRecusaECuradaPeloGrafo(void) {
    prepararGrafoDeTeste();
    retornoDoOriginal = NO;
    FalsoGrafo *grafo = novoGrafo();
    ligarNoGrafo(grafo, novoFisico(nil, nil).videoCaptureOutput, novaEntrada(nil));
    conferir(@"falha: original que recusa liga a marca", g_faulted, YES);
    pararGrafoDeTeste(grafo);
    conferir(@"falha: soltar o grafo do original que recusa desliga a marca", g_faulted, NO);
}

static void fonteMestre(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *primeiro = fisicoLigadoPeloVideo(grafo, nil, nil);
    FalsoFisico *segundo = fisicoLigadoPeloVideo(grafo, nil, nil);
    FalsoFisico *deOutroGrafo = fisicoLigadoPeloVideo(novoGrafo(), nil, nil);
    conferir(@"grafo: o primeiro físico do grafo é a fonte mestre", contextoDe(primeiro).masterSource, YES);
    conferir(@"grafo: o segundo físico do grafo não é a fonte mestre", contextoDe(segundo).masterSource, NO);
    conferir(@"grafo: o primeiro físico de outro grafo é a fonte mestre", contextoDe(deOutroGrafo).masterSource, YES);
    ligarNoGrafo(grafo, primeiro.stillImageOutput, novaEntrada(nil));
    conferir(@"grafo: o mesmo físico reaproveita o contexto", g_contexts.count == 3, YES);
    conferir(@"grafo: o mesmo físico marca a foto no mesmo contexto", contextoDe(primeiro).stillConnected, YES);
    conferir(@"grafo: o mesmo físico mantém o vídeo marcado", contextoDe(primeiro).videoConnected, YES);
}

static Cena *cenaDeGravacaoDireta(FalsoFisico **fisico) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena comSaida:@"saida do sensor" entrada:novaEntrada([objc_getClass("BWVideoCompressorNode") new])];
    *fisico = fisicoLigadoPeloVideo(cena.grafo, nil, nil);
    [chamadasAoOriginal removeAllObjects];
    [nosCriados removeAllObjects];
    g_directRecording = YES;
    return cena;
}

static void gravacaoDiretaLigaNaOrdem(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    conferir(@"gravação direta: liga", [cena ligar], YES);
    conferir(@"gravação direta: chama o original três vezes", chamadasAoOriginal.count == 3, YES);
    conferir(@"gravação direta: liga o sensor à primeira entrada do funil", chamadaDoOriginal(0, cena.grafo, cena.saida, @"entrada0"), YES);
    conferir(@"gravação direta: liga a fonte de gravação à segunda entrada", chamadaDoOriginal(1, cena.grafo, @"saida:OBSBridgeRecord", @"entrada1"), YES);
    conferir(@"gravação direta: liga o funil ao compressor", chamadaDoOriginal(2, cena.grafo, @"saida:funil", cena.entrada), YES);
}

static void gravacaoDiretaCriaOsNos(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    [cena ligar];
    NSDictionary *funil = noCriadoNaPosicao(1);
    conferir(@"gravação direta: cria dois nós", nosCriados.count == 2, YES);
    conferir(@"gravação direta: cria a fonte de 1920x1080 em faixa de vídeo",
        fonteCriadaNaPosicao(0, @"OBSBridgeRecord", atributosDoVideo(1920, 1080, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange)), YES);
    conferir(@"gravação direta: cria o funil", [funil[@"classe"] isEqual:@"BWFunnelNode"], YES);
    conferir(@"gravação direta: cria o funil de duas entradas", [funil[@"entradas"] isEqual:@2], YES);
    conferir(@"gravação direta: cria o funil de vídeo", [funil[@"tipo"] isEqual:@(kCMMediaType_Video)], YES);
    conferir(@"gravação direta: põe a fonte e o funil no grafo", cena.grafo.nos.count == 3, YES);
}

static void gravacaoDiretaGuardaNoContexto(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    [cena ligar];
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"gravação direta: guarda a fonte", contexto.recordSource != nil, YES);
    conferir(@"gravação direta: guarda o funil", [NSStringFromClass([contexto.recordFunnel class]) isEqual:@"BWFunnelNode"], YES);
    conferir(@"gravação direta: guarda as entradas", [contexto.recordInputs isEqual:@[@"entrada0", @"entrada1", cena.entrada]], YES);
    conferir(@"gravação direta: conta a conexão", g_recordConnections == 1, YES);
    conferir(@"gravação direta: conta o redirecionamento", g_redirected == 1, YES);
    conferir(@"gravação direta: não marca falha", g_faulted, NO);
}

static void gravacaoDiretaSoUmaVez(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    [cena ligar];
    conferir(@"gravação direta: segunda ligação repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: segunda ligação liga o sensor ao compressor", chamadaDoOriginal(3, cena.grafo, cena.saida, cena.entrada), YES);
    conferir(@"gravação direta: segunda ligação não conta a conexão", g_recordConnections == 1, YES);
}

static void gravacaoDiretaParaNaPrimeiraFalha(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    retornoDoOriginal = NO;
    conferir(@"gravação direta: se a primeira ligação falha, devolve o não do caminho real", [cena ligar], NO);
    conferir(@"gravação direta: se a primeira ligação falha, tenta o sensor no compressor", chamadasAoOriginal.count == 2 && chamadaDoOriginal(1, cena.grafo, cena.saida, cena.entrada), YES);
    conferir(@"gravação direta: se a primeira ligação falha, não conta", g_recordConnections == 0, YES);
}

static void gravacaoDiretaSemContextoMestre(void) {
    prepararGrafoDeTeste();
    Cena *cena = [Cena comSaida:@"saida do sensor" entrada:novaEntrada([objc_getClass("BWVideoCompressorNode") new])];
    [g_redirectedGraphs addObject:chaveDe(cena.grafo)];
    g_directRecording = YES;
    conferir(@"gravação direta: sem contexto mestre do grafo repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: sem contexto mestre não cria nada", nosCriados.count == 0, YES);
    conferir(@"gravação direta: sem contexto mestre liga o sensor ao compressor", [cena chamouOriginalNaPosicao:0], YES);
}

static void gravacaoDiretaComGrafoQueNaoAceita(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    cena.grafo.aceitaNos = NO;
    conferir(@"gravação direta: fonte que o grafo não aceita repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: fonte que o grafo não aceita liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: fonte que o grafo não aceita não fica guardada", contextoDe(fisico).recordSource == nil, YES);
}

static void gravacaoDiretaComFunilInvalido(void) {
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    entradasDoFunil = @[@"entrada0"];
    conferir(@"gravação direta: funil com uma entrada repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: funil com uma entrada liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: funil com uma entrada não fica guardado", contextoDe(fisico).recordFunnel == nil, YES);
    cena = cenaDeGravacaoDireta(&fisico);
    entradasDoFunil = (NSArray *)@"não é lista";
    conferir(@"gravação direta: funil sem lista de entradas repassa ao original", [cena ligar], YES);
}

static void gravacaoDiretaComFunilDeAssinaturaDiferente(void) {
    objc_disposeClassPair(objc_getClass("BWFunnelNode"));
    instalarFunil("@24@0:8i16i20");
    FalsoFisico *fisico = nil;
    Cena *cena = cenaDeGravacaoDireta(&fisico);
    conferir(@"gravação direta: funil com assinatura diferente repassa ao original", [cena ligar], YES);
    conferir(@"gravação direta: funil com assinatura diferente liga o sensor ao compressor", chamadasAoOriginal.count == 1 && [cena chamouOriginalNaPosicao:0], YES);
    conferir(@"gravação direta: funil com assinatura diferente não vai ao grafo", cena.grafo.nos.count == 2, YES);
    conferir(@"gravação direta: funil com assinatura diferente não fica guardado", contextoDe(fisico).recordFunnel == nil, YES);
    objc_disposeClassPair(objc_getClass("BWFunnelNode"));
    instalarFunil(abiDoFunil);
}

static void contratoDaConcessaoDoGrafo(void) {
    concessaoSemOriginal();
    concessaoDesligada();
    concessaoComFalhaEPedidoVigente();
    grafoJaRedirecionadoSemConcessao();
    fisicoDeGrafoRedirecionadoSemConcessao();
    aplicativoForaDaLista();
    aplicativosObservados();
    destinoQueNaoEFisico();
    compressorComGravacaoDiretaDesligada();
}

static void contratoDoVideoDoGrafo(void) {
    videoCriaFonteELiga();
    videoMarcaOContexto();
    videoContaORedirecionamento();
    videoReaproveitaAFonte();
    grafoComGanchoDeInicio();
    tamanhoDoVideoLimites();
    tamanhoDoVideoSemFormato();
}

static void contratoDaFotoEDosMetadados(void) {
    fotoCriaFonteELiga();
    fotoMarcaOContexto();
    metadadosCriamOLigamONo();
    metadadosMarcamOContexto();
}

static void contratoDasFalhasDoGrafo(void) {
    previaLigaPeloSubstitutoDoVideo();
    previaDepoisDoVideoLigaPelaSegundaFonte();
    previaComProfundidadeLigaPeloFisicoReal();
    saidaSemPapel();
    saidaSemPapelNaoDerrubaAInjecaoDoVideo();
    originalQueRecusa();
    grafoQueNaoAceitaNos();
    fonteQueNaoNasce();
    excecaoDoOriginal();
    excecaoDoSubstitutoLigaOCaminhoReal();
    excecaoDoOriginalForaDoFisico();
    excecaoDoOriginalEmAplicativoDeFora();
    limiteDeContextos();
    marcaDeFalhaCuradaPeloGrafoSolto();
    grafoReligadoSaiDosEsquecidos();
    marcaDeFalhaContinuaEnquantoOGrafoVive();
    limiteDeContextosCuradoPeloQuintoGrafo();
    marcaDeFalhaPeloOriginalQueRecusaECuradaPeloGrafo();
    fonteMestre();
}

static void contratoDaGravacaoDireta(void) {
    gravacaoDiretaLigaNaOrdem();
    gravacaoDiretaCriaOsNos();
    gravacaoDiretaGuardaNoContexto();
    gravacaoDiretaSoUmaVez();
    gravacaoDiretaParaNaPrimeiraFalha();
    gravacaoDiretaSemContextoMestre();
    gravacaoDiretaComGrafoQueNaoAceita();
    gravacaoDiretaComFunilInvalido();
}

static void contratoDoGrafo(void) {
    instalarNosFalsos(abiDoFunil);
    contratoDaConcessaoDoGrafo();
    contratoDoVideoDoGrafo();
    contratoDaFotoEDosMetadados();
    contratoDasFalhasDoGrafo();
    gravacaoDiretaComFunilDeAssinaturaDiferente();
    contratoDaGravacaoDireta();
}
