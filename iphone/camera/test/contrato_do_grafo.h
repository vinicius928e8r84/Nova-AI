@interface FalsoGrafo : NSObject
@property (nonatomic, strong) id applicationID;
@property (nonatomic) BOOL aceitaNos;
@property (nonatomic, strong) NSMutableArray *nos;
@end

@implementation FalsoGrafo
- (instancetype)init {
    if ((self = [super init])) {
        _aceitaNos = YES;
        _nos = [NSMutableArray array];
    }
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
@end

@implementation FalsoFisico
@end

static NSMutableArray<NSArray *> *chamadasAoOriginal;
static NSMutableArray<NSDictionary *> *nosCriados;
static NSArray *entradasDoFunil;
static BOOL retornoDoOriginal;
static BOOL originalLanca;
static BOOL criacaoDeNoFalha;
static const char *const abiDoFunil = "@24@0:8i16I20";

static BOOL originalDeTeste(id grafo, SEL seletor, id saida, id entrada, id etapa) {
    [chamadasAoOriginal addObject:@[grafo, NSStringFromSelector(seletor), saida, entrada, etapa]];
    if (originalLanca) @throw [NSException exceptionWithName:@"ExcecaoDeTeste" reason:@"teste" userInfo:nil];
    return retornoDoOriginal;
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

static void instalarNosFalsos(const char *abiDoNoDoFunil) {
    definirMetodo("BWDeferredProcessingSourceNode", "initWithPortTypes:attributes:colorSpaceProperties:", "@36@0:8@16@24i32",
        ^id(id esse, NSArray *portas, NSDictionary *atributos, int espaco) {
            if (criacaoDeNoFalha) return nil;
            [nosCriados addObject:@{@"classe": NSStringFromClass([esse class]), @"portas": portas, @"atributos": atributos, @"espaco": @(espaco)}];
            return esse;
        });
    definirMetodo("BWDeferredProcessingSourceNode", "outputForPortType:", "@24@0:8@16", ^id(id esse, NSString *porta) {
        return [@"saida:" stringByAppendingString:porta];
    });
    definirMetodo("BWMetadataSourceNode", "initWithFormatDescription:clock:", "@32@0:8^{opaqueCMFormatDescription=}16^{OpaqueCMClock=}24",
        ^id(id esse, CMFormatDescriptionRef formato, CMClockRef relogio) {
            if (criacaoDeNoFalha) return nil;
            [nosCriados addObject:@{@"classe": NSStringFromClass([esse class]),
                @"tipo": @(CMFormatDescriptionGetMediaType(formato)), @"relogioDoHost": @(relogio == CMClockGetHostTimeClock())}];
            return esse;
        });
    definirMetodo("BWMetadataSourceNode", "output", "@16@0:8", ^id(id esse) { return @"saida:metadados"; });
    definirMetodo("BWFunnelNode", "initWithNumberOfInputs:mediaType:", abiDoNoDoFunil, ^id(id esse, int entradas, unsigned tipo) {
        [nosCriados addObject:@{@"classe": NSStringFromClass([esse class]), @"entradas": @(entradas), @"tipo": @(tipo)}];
        return esse;
    });
    definirMetodo("BWFunnelNode", "inputs", "@16@0:8", ^id(id esse) { return entradasDoFunil; });
    definirMetodo("BWFunnelNode", "output", "@16@0:8", ^id(id esse) { return @"saida:funil"; });
    classeNomeada("BWVideoCompressorNode");
}

static id formatoDeVideo(int largura, int altura) {
    CMVideoFormatDescriptionRef formato = NULL;
    CMVideoFormatDescriptionCreate(NULL, kCMVideoCodecType_JPEG, largura, altura, NULL, &formato);
    return CFBridgingRelease(formato);
}

static void prepararGrafoDeTeste(void) {
    g_lock = [NSRecursiveLock new];
    g_contexts = [NSMutableDictionary new];
    g_redirectedGraphs = [NSMutableSet new];
    g_graphClasses = [NSMutableSet new];
    g_observedAppIDs = [NSMutableSet new];
    g_allowedAppIDs = [NSSet setWithObject:@"teste.camera"];
    g_enabled = YES;
    g_continuous = YES;
    g_faulted = NO;
    g_expires = 0;
    g_directRecording = NO;
    g_redirected = 0;
    g_contextLimitHits = 0;
    g_startHookDispatchMisses = 0;
    g_recordConnections = 0;
    g_physicalClass = [FalsoFisico class];
    g_originalConnect = originalDeTeste;
    chamadasAoOriginal = [NSMutableArray array];
    nosCriados = [NSMutableArray array];
    entradasDoFunil = @[@"entrada0", @"entrada1"];
    retornoDoOriginal = YES;
    originalLanca = NO;
    criacaoDeNoFalha = NO;
}

static FalsoGrafo *novoGrafo(void) {
    FalsoGrafo *grafo = [FalsoGrafo new];
    grafo.applicationID = @"teste.camera";
    return grafo;
}

static FalsoFisico *novoFisico(id formatoAoVivo, id formato) {
    FalsoFisico *fisico = [FalsoFisico new];
    NSMutableArray *saidas = [NSMutableArray array];
    for (int i = 0; i < 3; i++) {
        FalsaSaida *saida = [FalsaSaida new];
        saida.node = fisico;
        saida.liveFormat = formatoAoVivo;
        saida.format = formato;
        [saidas addObject:saida];
    }
    fisico.videoCaptureOutput = saidas[0];
    fisico.stillImageOutput = saidas[1];
    fisico.detectedObjectsOutput = saidas[2];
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

static BOOL chamadaDoOriginal(NSUInteger posicao, id grafo, id saida, id entrada) {
    if (posicao >= chamadasAoOriginal.count) return NO;
    NSArray *chamada = chamadasAoOriginal[posicao];
    return chamada[0] == grafo && [chamada[1] isEqual:@"connectOutput:toInput:pipelineStage:"] && [chamada[2] isEqual:saida]
        && [chamada[3] isEqual:entrada] && [chamada[4] isEqual:@"etapa"];
}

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

static BOOL noCriadoComoEsperado(NSUInteger posicao, NSString *porta, NSDictionary *atributos) {
    if (posicao >= nosCriados.count) return NO;
    NSDictionary *no = nosCriados[posicao];
    return [no[@"classe"] isEqual:@"OBSBridgeSoftwareSource"] && [no[@"portas"] isEqual:@[porta]]
        && [no[@"atributos"] isEqual:atributos] && [no[@"espaco"] isEqual:@3];
}

static void grafoSemConcessao(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsaSaida *saida = [FalsaSaida new];
    FalsaEntrada *entrada = novaEntrada(nil);
    g_originalConnect = NULL;
    conferir(@"grafo: sem o original, recusa e não chama ninguém", !ligarNoGrafo(grafo, saida, entrada) && chamadasAoOriginal.count == 0, YES);
    g_originalConnect = originalDeTeste;
    g_enabled = NO;
    retornoDoOriginal = YES;
    BOOL devolveSim = ligarNoGrafo(grafo, saida, entrada);
    retornoDoOriginal = NO;
    BOOL devolveNao = ligarNoGrafo(grafo, saida, entrada);
    conferir(@"grafo: concessão desligada repassa os cinco argumentos e devolve o retorno do original",
        devolveSim && !devolveNao && chamadasAoOriginal.count == 2 && chamadaDoOriginal(0, grafo, saida, entrada) && chamadaDoOriginal(1, grafo, saida, entrada), YES);
    conferir(@"grafo: concessão desligada anota o aplicativo observado e não redireciona",
        [g_observedAppIDs isEqualToSet:[NSSet setWithObject:@"teste.camera"]] && g_contexts.count == 0 && g_redirectedGraphs.count == 0, YES);

    prepararGrafoDeTeste();
    g_faulted = YES;
    g_expires = [[NSDate date] timeIntervalSince1970] + 60;
    g_continuous = NO;
    conferir(@"grafo: concessão com falha e pedido vigente de aplicativo permitido recusa sem chamar o original",
        !ligarNoGrafo(grafo, saida, entrada) && chamadasAoOriginal.count == 0, YES);
    g_allowedAppIDs = [NSSet set];
    conferir(@"grafo: concessão com falha e aplicativo fora da lista repassa ao original",
        ligarNoGrafo(grafo, saida, entrada) && chamadaDoOriginal(0, grafo, saida, entrada), YES);

    prepararGrafoDeTeste();
    g_enabled = NO;
    [g_redirectedGraphs addObject:chaveDe(grafo)];
    conferir(@"grafo: grafo já redirecionado sem concessão recusa sem chamar o original",
        !ligarNoGrafo(grafo, saida, entrada) && chamadasAoOriginal.count == 0, YES);
}

static void grafoComAplicativoForaDaLista(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsaSaida *saida = [FalsaSaida new];
    FalsaEntrada *entrada = novaEntrada(nil);
    g_allowedAppIDs = [NSSet setWithObject:@"outro.app"];
    conferir(@"grafo: aplicativo fora da lista repassa ao original", ligarNoGrafo(grafo, saida, entrada) && chamadaDoOriginal(0, grafo, saida, entrada), YES);
    [g_redirectedGraphs addObject:chaveDe(grafo)];
    NSUInteger antes = chamadasAoOriginal.count;
    conferir(@"grafo: aplicativo fora da lista em grafo já redirecionado recusa", !ligarNoGrafo(grafo, saida, entrada) && chamadasAoOriginal.count == antes, YES);

    prepararGrafoDeTeste();
    for (int i = 0; i < 32; i++) [g_observedAppIDs addObject:[NSString stringWithFormat:@"app%d", i]];
    ligarNoGrafo(grafo, saida, entrada);
    conferir(@"grafo: guarda no máximo 32 aplicativos observados", g_observedAppIDs.count == 32 && ![g_observedAppIDs containsObject:@"teste.camera"], YES);

    prepararGrafoDeTeste();
    grafo.applicationID = @42;
    ligarNoGrafo(grafo, saida, entrada);
    conferir(@"grafo: identificador que não é texto não entra nos observados", g_observedAppIDs.count == 0, YES);
}

static void grafoComDestinoQueNaoEFisico(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsaSaida *saida = [FalsaSaida new];
    saida.node = [NSObject new];
    FalsaEntrada *entrada = novaEntrada(nil);
    conferir(@"grafo: saída de nó que não é o físico repassa ao original sem redirecionar",
        ligarNoGrafo(grafo, saida, entrada) && chamadaDoOriginal(0, grafo, saida, entrada) && g_contexts.count == 0 && g_redirected == 0 && g_redirectedGraphs.count == 0, YES);
    saida.node = nil;
    conferir(@"grafo: saída sem nó repassa ao original", ligarNoGrafo(grafo, saida, entrada) && chamadasAoOriginal.count == 2, YES);
    g_directRecording = NO;
    FalsaEntrada *paraCompressor = novaEntrada([objc_getClass("BWVideoCompressorNode") new]);
    [g_redirectedGraphs addObject:chaveDe(grafo)];
    NSUInteger antes = chamadasAoOriginal.count;
    conferir(@"grafo: destino do compressor com a gravação direta desligada segue o caminho comum",
        ligarNoGrafo(grafo, saida, paraCompressor) && chamadasAoOriginal.count == antes + 1 && nosCriados.count == 0, YES);
}

static void grafoComPapelDoVideo(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(formatoDeVideo(1920, 1080), nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    BOOL ligou = ligarNoGrafo(grafo, fisico.videoCaptureOutput, entrada);
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"grafo: vídeo cria a fonte de software com o tamanho do formato ao vivo",
        ligou && grafo.nos.count == 1 && nosCriados.count == 1 && noCriadoComoEsperado(0, @"OBSBridgeVideo", atributosDoVideo(1920, 1080, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)), YES);
    conferir(@"grafo: vídeo liga a saída da fonte no lugar da física",
        chamadasAoOriginal.count == 1 && chamadaDoOriginal(0, grafo, @"saida:OBSBridgeVideo", entrada), YES);
    conferir(@"grafo: vídeo marca só o vídeo como ligado e guarda o tamanho",
        contexto.videoConnected && !contexto.stillConnected && !contexto.metadataConnected && contexto.videoWidth == 1920 && contexto.videoHeight == 1080 && contexto.graph == grafo && contexto.physical == fisico, YES);
    conferir(@"grafo: vídeo conta o redirecionamento, a classe do grafo e a falta do gancho de início",
        g_redirected == 1 && [g_graphClasses isEqualToSet:[NSSet setWithObject:@"FalsoGrafo"]] && g_startHookDispatchMisses == 1 && [g_redirectedGraphs containsObject:chaveDe(grafo)] && !g_faulted, YES);
    conferir(@"grafo: primeiro contexto do grafo é a fonte mestre", contexto.masterSource, YES);
    ligarNoGrafo(grafo, fisico.videoCaptureOutput, novaEntrada(nil));
    conferir(@"grafo: segunda ligação do vídeo reaproveita a fonte", grafo.nos.count == 1 && nosCriados.count == 1 && chamadasAoOriginal.count == 2 && g_redirected == 2 && g_contexts.count == 1, YES);

    Class comGancho = objc_allocateClassPair([FalsoGrafo class], "FalsoGrafoComGancho", 0);
    class_addMethod(comGancho, sel_registerName("start:"), (IMP)bridgeGraphStart, "B24@0:8^@16");
    objc_registerClassPair(comGancho);
    FalsoGrafo *grafoComGancho = [comGancho new];
    grafoComGancho.applicationID = @"teste.camera";
    FalsoFisico *outro = novoFisico(nil, nil);
    prepararGrafoDeTeste();
    ligarNoGrafo(grafoComGancho, outro.videoCaptureOutput, entrada);
    conferir(@"grafo: grafo com o gancho de início instalado não conta falta", g_startHookDispatchMisses == 0 && [g_graphClasses containsObject:@"FalsoGrafoComGancho"], YES);
}

static void grafoComTamanhoDoVideo(void) {
    int casos[][4] = {{320, 240, 320, 240}, {4096, 4096, 4096, 4096}, {319, 240, 1584, 1188}, {320, 239, 1584, 1188},
        {4097, 1080, 1584, 1188}, {1920, 4097, 1584, 1188}};
    for (size_t i = 0; i < sizeof(casos) / sizeof(casos[0]); i++) {
        prepararGrafoDeTeste();
        FalsoFisico *fisico = novoFisico(formatoDeVideo(casos[i][0], casos[i][1]), nil);
        ligarNoGrafo(novoGrafo(), fisico.videoCaptureOutput, novaEntrada(nil));
        OBSBridgeContext *contexto = contextoDe(fisico);
        conferir([NSString stringWithFormat:@"grafo: tamanho %dx%d vira %dx%d", casos[i][0], casos[i][1], casos[i][2], casos[i][3]],
            contexto.videoWidth == (NSUInteger)casos[i][2] && contexto.videoHeight == (NSUInteger)casos[i][3], YES);
    }
    prepararGrafoDeTeste();
    FalsoFisico *semFormato = novoFisico(nil, nil);
    ligarNoGrafo(novoGrafo(), semFormato.videoCaptureOutput, novaEntrada(nil));
    conferir(@"grafo: sem formato usa 1584x1188", contextoDe(semFormato).videoWidth == 1584 && contextoDe(semFormato).videoHeight == 1188, YES);
    prepararGrafoDeTeste();
    FalsoFisico *formatoAlternativo = novoFisico(nil, formatoDeVideo(1280, 720));
    ligarNoGrafo(novoGrafo(), formatoAlternativo.videoCaptureOutput, novaEntrada(nil));
    conferir(@"grafo: sem formato ao vivo usa o formato da saída", contextoDe(formatoAlternativo).videoWidth == 1280 && contextoDe(formatoAlternativo).videoHeight == 720, YES);
    prepararGrafoDeTeste();
    AudioStreamBasicDescription descricaoDeAudio = {44100, kAudioFormatLinearPCM, kAudioFormatFlagIsSignedInteger, 2, 1, 2, 1, 16, 0};
    CMAudioFormatDescriptionRef formatoDeAudio = NULL;
    CMAudioFormatDescriptionCreate(NULL, &descricaoDeAudio, 0, NULL, 0, NULL, NULL, &formatoDeAudio);
    FalsoFisico *formatoDeOutroTipo = novoFisico(CFBridgingRelease(formatoDeAudio), nil);
    ligarNoGrafo(novoGrafo(), formatoDeOutroTipo.videoCaptureOutput, novaEntrada(nil));
    conferir(@"grafo: formato que não é de vídeo usa 1584x1188", contextoDe(formatoDeOutroTipo).videoWidth == 1584 && contextoDe(formatoDeOutroTipo).videoHeight == 1188, YES);
}

static void grafoComPapelDaFotoEDosMetadados(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(formatoDeVideo(1920, 1080), nil);
    FalsaEntrada *entrada = novaEntrada(nil);
    BOOL ligou = ligarNoGrafo(grafo, fisico.stillImageOutput, entrada);
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"grafo: foto cria a fonte de 4032x3024 e liga a saída dela",
        ligou && noCriadoComoEsperado(0, @"OBSBridgeStill", atributosDoVideo(4032, 3024, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)) && chamadaDoOriginal(0, grafo, @"saida:OBSBridgeStill", entrada), YES);
    conferir(@"grafo: foto marca só a foto como ligada", contexto.stillConnected && !contexto.videoConnected && !contexto.metadataConnected && contexto.stillSource && !contexto.videoSource && g_redirected == 1, YES);
    ligarNoGrafo(grafo, fisico.stillImageOutput, entrada);
    conferir(@"grafo: segunda ligação da foto reaproveita a fonte", nosCriados.count == 1 && grafo.nos.count == 1, YES);

    prepararGrafoDeTeste();
    FalsoFisico *comMetadados = novoFisico(nil, nil);
    FalsoGrafo *outroGrafo = novoGrafo();
    FalsaEntrada *outraEntrada = novaEntrada(nil);
    ligou = ligarNoGrafo(outroGrafo, comMetadados.detectedObjectsOutput, outraEntrada);
    contexto = contextoDe(comMetadados);
    NSDictionary *no = nosCriados.firstObject;
    conferir(@"grafo: metadados criam o nó com formato de metadados e o relógio do host",
        ligou && nosCriados.count == 1 && [no[@"classe"] isEqual:@"BWMetadataSourceNode"] && [no[@"tipo"] isEqual:@(kCMMediaType_Metadata)] && [no[@"relogioDoHost"] isEqual:@YES], YES);
    conferir(@"grafo: metadados ligam a saída do nó e marcam só os metadados",
        chamadaDoOriginal(0, outroGrafo, @"saida:metadados", outraEntrada) && contexto.metadataConnected && !contexto.videoConnected && !contexto.stillConnected && outroGrafo.nos.count == 1, YES);
    ligarNoGrafo(outroGrafo, comMetadados.detectedObjectsOutput, outraEntrada);
    conferir(@"grafo: segunda ligação dos metadados reaproveita o nó", nosCriados.count == 1, YES);
}

static void grafoComFalhas(void) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *fisico = novoFisico(nil, nil);
    FalsaSaida *desconhecida = [FalsaSaida new];
    desconhecida.node = fisico;
    conferir(@"grafo: saída que não tem papel marca falha e recusa",
        !ligarNoGrafo(grafo, desconhecida, novaEntrada(nil)) && g_faulted && chamadasAoOriginal.count == 0 && g_contexts.count == 0 && [g_redirectedGraphs containsObject:chaveDe(grafo)], YES);

    prepararGrafoDeTeste();
    retornoDoOriginal = NO;
    fisico = novoFisico(nil, nil);
    conferir(@"grafo: original que recusa marca falha e deixa a ligação sem marca",
        !ligarNoGrafo(grafo, fisico.videoCaptureOutput, novaEntrada(nil)) && g_faulted && !contextoDe(fisico).videoConnected && g_redirected == 0, YES);

    prepararGrafoDeTeste();
    grafo.aceitaNos = NO;
    fisico = novoFisico(nil, nil);
    conferir(@"grafo: nó que o grafo não aceita marca falha e não chama o original",
        !ligarNoGrafo(grafo, fisico.videoCaptureOutput, novaEntrada(nil)) && g_faulted && chamadasAoOriginal.count == 0, YES);

    prepararGrafoDeTeste();
    criacaoDeNoFalha = YES;
    grafo.aceitaNos = YES;
    fisico = novoFisico(nil, nil);
    conferir(@"grafo: fonte que não nasce marca falha e não chama o original",
        !ligarNoGrafo(grafo, fisico.stillImageOutput, novaEntrada(nil)) && g_faulted && chamadasAoOriginal.count == 0, YES);
    prepararGrafoDeTeste();
    criacaoDeNoFalha = YES;
    fisico = novoFisico(nil, nil);
    conferir(@"grafo: nó de metadados que não nasce marca falha e não chama o original",
        !ligarNoGrafo(grafo, fisico.detectedObjectsOutput, novaEntrada(nil)) && g_faulted && chamadasAoOriginal.count == 0, YES);

    prepararGrafoDeTeste();
    originalLanca = YES;
    fisico = novoFisico(nil, nil);
    conferir(@"grafo: exceção do original marca falha e recusa",
        !ligarNoGrafo(grafo, fisico.videoCaptureOutput, novaEntrada(nil)) && g_faulted && chamadasAoOriginal.count == 1, YES);
}

static void grafoComContextos(void) {
    prepararGrafoDeTeste();
    NSMutableArray *fisicos = [NSMutableArray array];
    BOOL todosLigaram = YES;
    for (int i = 0; i < 4; i++) {
        FalsoFisico *fisico = novoFisico(nil, nil);
        [fisicos addObject:fisico];
        todosLigaram = todosLigaram && ligarNoGrafo(novoGrafo(), fisico.videoCaptureOutput, novaEntrada(nil));
    }
    conferir(@"grafo: quatro contextos entram sem falha", todosLigaram && g_contexts.count == 4 && !g_faulted && g_contextLimitHits == 0 && g_redirected == 4, YES);
    FalsoFisico *quinto = novoFisico(nil, nil);
    conferir(@"grafo: o quinto contexto é recusado, conta o limite e marca falha",
        !ligarNoGrafo(novoGrafo(), quinto.videoCaptureOutput, novaEntrada(nil)) && g_contexts.count == 4 && g_contextLimitHits == 1 && g_faulted && !contextoDe(quinto), YES);

    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    FalsoFisico *primeiro = novoFisico(nil, nil);
    FalsoFisico *segundo = novoFisico(nil, nil);
    ligarNoGrafo(grafo, primeiro.videoCaptureOutput, novaEntrada(nil));
    ligarNoGrafo(grafo, segundo.videoCaptureOutput, novaEntrada(nil));
    FalsoFisico *deOutroGrafo = novoFisico(nil, nil);
    ligarNoGrafo(novoGrafo(), deOutroGrafo.videoCaptureOutput, novaEntrada(nil));
    conferir(@"grafo: só o primeiro físico do grafo é a fonte mestre",
        contextoDe(primeiro).masterSource && !contextoDe(segundo).masterSource && contextoDe(deOutroGrafo).masterSource && g_contexts.count == 3, YES);
    ligarNoGrafo(grafo, primeiro.stillImageOutput, novaEntrada(nil));
    conferir(@"grafo: o mesmo físico reaproveita o contexto", g_contexts.count == 3 && contextoDe(primeiro).stillConnected && contextoDe(primeiro).videoConnected, YES);
}

static FalsoGrafo *grafoJaRedirecionadoParaGravar(FalsoFisico **fisico) {
    prepararGrafoDeTeste();
    FalsoGrafo *grafo = novoGrafo();
    *fisico = novoFisico(nil, nil);
    ligarNoGrafo(grafo, (*fisico).videoCaptureOutput, novaEntrada(nil));
    [chamadasAoOriginal removeAllObjects];
    [nosCriados removeAllObjects];
    g_directRecording = YES;
    return grafo;
}

static void grafoComGravacaoDireta(void) {
    FalsoFisico *fisico = nil;
    FalsoGrafo *grafo = grafoJaRedirecionadoParaGravar(&fisico);
    id saidaOriginal = @"saida do sensor";
    FalsaEntrada *compressor = novaEntrada([objc_getClass("BWVideoCompressorNode") new]);
    BOOL ligou = ligarNoGrafo(grafo, saidaOriginal, compressor);
    OBSBridgeContext *contexto = contextoDe(fisico);
    conferir(@"gravação direta: liga o sensor, a fonte de gravação e o funil ao compressor, nesta ordem",
        ligou && chamadasAoOriginal.count == 3 && chamadaDoOriginal(0, grafo, saidaOriginal, @"entrada0")
        && chamadaDoOriginal(1, grafo, @"saida:OBSBridgeRecord", @"entrada1") && chamadaDoOriginal(2, grafo, @"saida:funil", compressor), YES);
    NSDictionary *funil = nosCriados.count > 1 ? nosCriados[1] : nil;
    conferir(@"gravação direta: cria a fonte de 1920x1080 em faixa de vídeo e o funil de duas entradas",
        nosCriados.count == 2 && noCriadoComoEsperado(0, @"OBSBridgeRecord", atributosDoVideo(1920, 1080, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange))
        && [funil[@"classe"] isEqual:@"BWFunnelNode"] && [funil[@"entradas"] isEqual:@2] && [funil[@"tipo"] isEqual:@(kCMMediaType_Video)] && grafo.nos.count == 3, YES);
    conferir(@"gravação direta: guarda fonte, funil e entradas no contexto e conta a conexão",
        contexto.recordSource && [NSStringFromClass([contexto.recordFunnel class]) isEqual:@"BWFunnelNode"]
        && [contexto.recordInputs isEqual:@[@"entrada0", @"entrada1", compressor]] && g_recordConnections == 1 && g_redirected == 1 && !g_faulted, YES);
    conferir(@"gravação direta: segunda ligação recusa sem chamar o original",
        !ligarNoGrafo(grafo, saidaOriginal, compressor) && chamadasAoOriginal.count == 3 && g_recordConnections == 1, YES);

    grafo = grafoJaRedirecionadoParaGravar(&fisico);
    retornoDoOriginal = NO;
    conferir(@"gravação direta: se a primeira ligação falha, para nela e não conta",
        !ligarNoGrafo(grafo, saidaOriginal, compressor) && chamadasAoOriginal.count == 1 && g_recordConnections == 0, YES);

    grafo = grafoJaRedirecionadoParaGravar(&fisico);
    retornoDoOriginal = YES;
    conferir(@"gravação direta: o funil sai ligado ao destino original do compressor", ligarNoGrafo(grafo, saidaOriginal, compressor) && chamadaDoOriginal(2, grafo, @"saida:funil", compressor), YES);

    prepararGrafoDeTeste();
    grafo = novoGrafo();
    [g_redirectedGraphs addObject:chaveDe(grafo)];
    g_directRecording = YES;
    conferir(@"gravação direta: sem contexto mestre do grafo recusa e não cria nada",
        !ligarNoGrafo(grafo, saidaOriginal, compressor) && nosCriados.count == 0 && chamadasAoOriginal.count == 0, YES);

    grafo = grafoJaRedirecionadoParaGravar(&fisico);
    grafo.aceitaNos = NO;
    conferir(@"gravação direta: fonte que o grafo não aceita recusa sem chamar o original e sem guardar a fonte",
        !ligarNoGrafo(grafo, saidaOriginal, compressor) && chamadasAoOriginal.count == 0 && contextoDe(fisico).recordSource == nil, YES);

    grafo = grafoJaRedirecionadoParaGravar(&fisico);
    entradasDoFunil = @[@"entrada0"];
    conferir(@"gravação direta: funil com número de entradas diferente de dois recusa",
        !ligarNoGrafo(grafo, saidaOriginal, compressor) && chamadasAoOriginal.count == 0 && contextoDe(fisico).recordFunnel == nil, YES);
    grafo = grafoJaRedirecionadoParaGravar(&fisico);
    entradasDoFunil = (NSArray *)@"não é lista";
    conferir(@"gravação direta: funil sem lista de entradas recusa", !ligarNoGrafo(grafo, saidaOriginal, compressor), YES);

}

static void grafoComFunilDeAssinaturaDiferente(void) {
    objc_disposeClassPair(objc_getClass("BWFunnelNode"));
    instalarNosFalsos("@24@0:8i16i20");
    FalsoFisico *fisico = nil;
    FalsoGrafo *grafo = grafoJaRedirecionadoParaGravar(&fisico);
    FalsaEntrada *compressor = novaEntrada([objc_getClass("BWVideoCompressorNode") new]);
    conferir(@"gravação direta: funil com assinatura diferente recusa sem criar o funil",
        !ligarNoGrafo(grafo, @"saida do sensor", compressor) && chamadasAoOriginal.count == 0 && grafo.nos.count == 2 && contextoDe(fisico).recordFunnel == nil, YES);
    objc_disposeClassPair(objc_getClass("BWFunnelNode"));
    instalarNosFalsos(abiDoFunil);
}

static void contratoDoGrafo(void) {
    instalarNosFalsos(abiDoFunil);
    grafoSemConcessao();
    grafoComAplicativoForaDaLista();
    grafoComDestinoQueNaoEFisico();
    grafoComPapelDoVideo();
    grafoComTamanhoDoVideo();
    grafoComPapelDaFotoEDosMetadados();
    grafoComFalhas();
    grafoComContextos();
    grafoComFunilDeAssinaturaDiferente();
    grafoComGravacaoDireta();
}
