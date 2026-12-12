struct ContadorDeTeste { const char *chave; unsigned long *variavel; };
struct BooleanoDeTeste { const char *chave; BOOL *variavel; };
struct GanchoProntoDeTeste { const char *chave; void **variavel; };

static struct ContadorDeTeste contadoresDoEstado[] = {
    {"audioReplaced", &g_audioReplaced}, {"audioDropped", &g_audioDropped},
    {"audioFetchFailures", &g_audioFetchFailures}, {"recordConnections", &g_recordConnections},
    {"audioPcmReplaced", &g_pcmSubstituido}, {"audioPcmSilenced", &g_pcmSilenciado},
    {"audioPcmUnreplaced", &g_pcmNaoTrocado}, {"audioPcmFetchFailures", &g_pcmFalhasDeBusca},
    {"compressorImageSamples", &g_compressorImageSamples}, {"compressorControlSamples", &g_compressorControlSamples},
    {"photoPrepareBypasses", &g_photoPrepareBypasses}, {"photoStillRequests", &g_photoStillRequests},
    {"photoPortRemaps", &g_photoPortRemaps}, {"photoTimeMachineHandles", &g_photoTimeMachineHandles},
    {"photoTimeMachineOutputEmits", &g_photoTimeMachineOutputEmits},
    {"photoTimeMachineCompleteChecks", &g_photoTimeMachineCompleteChecks},
    {"photoTimeMachineCompleteTrue", &g_photoTimeMachineCompleteTrue},
    {"photoTimeMachineConnectionsResumed", &g_photoTimeMachineConnectionsResumed},
    {"photoCoordinatorRenders", &g_photoCoordinatorRenders}, {"photoSyntheticWillCaptures", &g_photoSyntheticWillCaptures},
    {"photoSyntheticCompletions", &g_photoSyntheticCompletions}, {"photoCoordinatorOutputEmits", &g_photoCoordinatorOutputEmits},
    {"photoGNRBypasses", &g_photoGNRBypasses}, {"emittedRecord", &g_emittedRecord},
    {"minimumBufferBudgets", &g_minimumBufferBudgets}, {"redirected", &g_redirected},
    {"suppressedStarts", &g_suppressedStarts}, {"emittedVideo", &g_emittedVideo}, {"emittedStill", &g_emittedStill},
    {"fetchFailures", &g_fetchFailures}, {"graphStarts", &g_graphStarts}, {"graphStartFailures", &g_graphStartFailures},
    {"graphStops", &g_graphStops}, {"contextLimitHits", &g_contextLimitHits},
    {"startHookDispatchMisses", &g_startHookDispatchMisses}, {"graphCommits", &g_graphCommits},
    {"graphCommitFailures", &g_graphCommitFailures}, {"connectionsResumed", &g_connectionsResumed},
    {"remoteQueueRenders", &g_remoteQueueRenders}, {"remoteQueuePortRemaps", &g_remoteQueuePortRemaps},
    {"remoteQueueRenderFailures", &g_remoteQueueRenderFailures}, {"graphStopsSkipped", &g_graphStopsSkipped},
    {"faultsCleared", &g_faultsCleared}, {"graphsReleased", &g_graphsReleased},
    {"forgottenGraphRenders", &g_forgottenGraphRenders},
};

static struct BooleanoDeTeste booleanosDoEstado[] = {
    {"audioInjection", &g_audioInjection}, {"directRecording", &g_directRecording},
    {"videoInjection", &g_videoInjection}, {"photoPrepareBypass", &g_photoPrepareBypass},
    {"continuous", &g_continuous}, {"previewOnly", &g_previewOnly}, {"hooksReady", &g_hooksReady},
};

static struct GanchoProntoDeTeste ganchosProntosDoEstado[] = {
    {"photoPrepareHookReady", (void **)&g_originalDevicePrepare},
    {"photoStillHookReady", (void **)&g_originalStreamPrepareStill},
    {"photoPortRemapHookReady", (void **)&g_originalTimeMachineRender},
    {"photoTimeMachineHandleHookReady", (void **)&g_originalTimeMachineHandle},
    {"photoCoordinatorRenderHookReady", (void **)&g_originalCoordinatorRender},
    {"photoGNRHookReady", (void **)&g_originalGNRRender},
};

#define QUANTIDADE_DE(tabela) (sizeof(tabela) / sizeof((tabela)[0]))

static NSDictionary *estadoGravadoPelaPonte(void) {
    Method serializar = class_getClassMethod([NSJSONSerialization class], @selector(dataWithJSONObject:options:error:));
    serializarOriginal = method_setImplementation(serializar, serializadorDeEstadoDeTeste());
    estadoGravado = nil;
    saveStatus();
    method_setImplementation(serializar, serializarOriginal);
    return estadoGravado ? [NSJSONSerialization JSONObjectWithData:estadoGravado options:0 error:nil] : @{};
}

static void conferirValores(NSString *grupo, NSDictionary *obtido, NSDictionary *esperado) {
    NSMutableArray *divergentes = [NSMutableArray array];
    for (NSString *chave in esperado) {
        if (![obtido[chave] isEqual:esperado[chave]]) [divergentes addObject:chave];
    }
    NSString *nome = [NSString stringWithFormat:@"estado: valores de %@", grupo];
    if (divergentes.count) nome = [nome stringByAppendingFormat:@" (divergem: %@)", [divergentes componentsJoinedByString:@", "]];
    conferir(nome, divergentes.count == 0, YES);
}

static NSDictionary *preencherContadores(void) {
    NSMutableDictionary *esperado = [NSMutableDictionary dictionary];
    for (NSUInteger i = 0; i < QUANTIDADE_DE(contadoresDoEstado); i++) {
        *contadoresDoEstado[i].variavel = 100 + i;
        esperado[@(contadoresDoEstado[i].chave)] = @(100 + i);
    }
    return esperado;
}

static NSDictionary *preencherBooleanos(void) {
    NSMutableDictionary *esperado = [NSMutableDictionary dictionary];
    for (NSUInteger i = 0; i < QUANTIDADE_DE(booleanosDoEstado); i++) {
        *booleanosDoEstado[i].variavel = i % 2 == 0;
        esperado[@(booleanosDoEstado[i].chave)] = @(i % 2 == 0);
    }
    return esperado;
}

static NSDictionary *preencherGanchosProntos(void) {
    NSMutableDictionary *esperado = [NSMutableDictionary dictionary];
    for (NSUInteger i = 0; i < QUANTIDADE_DE(ganchosProntosDoEstado); i++) {
        *ganchosProntosDoEstado[i].variavel = i % 2 == 0 ? (void *)estadoGravadoPelaPonte : NULL;
        esperado[@(ganchosProntosDoEstado[i].chave)] = @(i % 2 == 0);
    }
    return esperado;
}

static void booleanoLigadoSozinho(NSUInteger ligado) {
    NSMutableDictionary *esperado = [NSMutableDictionary dictionary];
    for (NSUInteger i = 0; i < QUANTIDADE_DE(booleanosDoEstado); i++) {
        *booleanosDoEstado[i].variavel = i == ligado;
        esperado[@(booleanosDoEstado[i].chave)] = @(i == ligado);
    }
    NSString *nome = [NSString stringWithFormat:@"só %s ligado", booleanosDoEstado[ligado].chave];
    conferirValores(nome, estadoGravadoPelaPonte(), esperado);
}

static void ganchoProntoSozinho(NSUInteger pronto) {
    NSMutableDictionary *esperado = [NSMutableDictionary dictionary];
    for (NSUInteger i = 0; i < QUANTIDADE_DE(ganchosProntosDoEstado); i++) {
        *ganchosProntosDoEstado[i].variavel = i == pronto ? (void *)estadoGravadoPelaPonte : NULL;
        esperado[@(ganchosProntosDoEstado[i].chave)] = @(i == pronto);
    }
    NSString *nome = [NSString stringWithFormat:@"só %s pronto", ganchosProntosDoEstado[pronto].chave];
    conferirValores(nome, estadoGravadoPelaPonte(), esperado);
}

static NSDictionary *preencherListasEUltimosEstados(void) {
    g_observedAppIDs = [NSMutableSet setWithObject:@"teste.observado"];
    g_allowedAppIDs = [NSSet setWithObject:@"teste.permitido"];
    g_graphClasses = [NSMutableSet setWithObject:@"BWGraphDeTeste"];
    g_audioPackets = [NSMutableArray arrayWithObjects:[NSData data], [NSData data], [NSData data], nil];
    g_audioSequence = 4294967299ULL;
    g_lastPhotoStreamSettings = @{@"foto": @1};
    g_lastTimeMachineFrame = @{@"quadro": @2};
    g_lastCoordinatorState = @{@"coordenador": @3};
    g_lastGNRFrame = @{@"gnr": @4};
    g_photoRoute = [@[@"rota-a", @"rota-b"] mutableCopy];
    g_remoteQueuePortType = @"PortTypeFront";
    g_lastCommitError = @"erro de teste";
    return @{
        @"observedAppIDs": @[@"teste.observado"], @"allowedAppIDs": @[@"teste.permitido"],
        @"graphClasses": @[@"BWGraphDeTeste"], @"audioQueued": @3, @"audioSequence": @4294967299ULL,
        @"lastPhotoStreamSettings": @{@"foto": @1}, @"lastTimeMachineFrame": @{@"quadro": @2},
        @"lastCoordinatorState": @{@"coordenador": @3}, @"lastGNRFrame": @{@"gnr": @4},
        @"photoRoute": @[@"rota-a", @"rota-b"], @"remoteQueuePortType": @"PortTypeFront",
        @"lastCommitError": @"erro de teste",
    };
}

static NSDictionary *preencherConcessao(BOOL comFalha) {
    g_enabled = YES;
    g_faulted = comFalha;
    g_grafosComFalha = comFalha ? [NSMutableSet setWithObject:[NSValue valueWithPointer:(const void *)1]] : [NSMutableSet set];
    g_expires = floor([[NSDate date] timeIntervalSince1970]) + 600;
    g_frameRate = 22;
    return @{@"enabled": @(!comFalha), @"faulted": @(comFalha), @"faultedGraphs": @(comFalha ? 1 : 0), @"expiresAt": @(g_expires), @"targetFPS": @22};
}

static void zerarEstadoDeTeste(void) {
    for (NSUInteger i = 0; i < QUANTIDADE_DE(contadoresDoEstado); i++) *contadoresDoEstado[i].variavel = 0;
    for (NSUInteger i = 0; i < QUANTIDADE_DE(booleanosDoEstado); i++) *booleanosDoEstado[i].variavel = NO;
    for (NSUInteger i = 0; i < QUANTIDADE_DE(ganchosProntosDoEstado); i++) *ganchosProntosDoEstado[i].variavel = NULL;
    g_enabled = NO; g_faulted = NO; g_grafosComFalha = nil; g_expires = 0; g_frameRate = 5;
    g_audioPackets = nil; g_audioSequence = 0; g_contexts = nil;
    g_lastPhotoStreamSettings = nil; g_lastTimeMachineFrame = nil; g_lastCoordinatorState = nil; g_lastGNRFrame = nil;
    g_photoRoute = nil; g_remoteQueuePortType = nil; g_lastCommitError = nil;
}

static void conferirCadaChaveTemValor(NSDictionary *estado, NSArray<NSDictionary *> *gruposConferidos) {
    NSMutableSet *conferidas = [NSMutableSet setWithObjects:@"pid", @"timestamp", @"version", @"sessions", @"contextCount", nil];
    for (NSDictionary *grupo in gruposConferidos) [conferidas addObjectsFromArray:grupo.allKeys];
    conferir(@"estado: toda chave do JSON tem valor conferido", [conferidas isEqualToSet:[NSSet setWithArray:estado.allKeys]], YES);
}

static void valoresDoEstado(NSString *versao) {
    NSDictionary *contadores = preencherContadores();
    NSDictionary *booleanos = preencherBooleanos();
    NSDictionary *ganchos = preencherGanchosProntos();
    NSDictionary *listas = preencherListasEUltimosEstados();
    NSDictionary *concessao = preencherConcessao(NO);
    NSTimeInterval antes = [[NSDate date] timeIntervalSince1970];
    NSDictionary *estado = estadoGravadoPelaPonte();
    conferirValores(@"contadores", estado, contadores);
    conferirValores(@"booleanos", estado, booleanos);
    conferirValores(@"ganchos prontos", estado, ganchos);
    conferirValores(@"listas e últimos estados", estado, listas);
    conferirValores(@"concessão válida", estado, concessao);
    conferirValores(@"identidade", estado, @{@"version": versao ?: @"", @"pid": @([NSProcessInfo processInfo].processIdentifier), @"contextCount": @0});
    conferir(@"estado: o carimbo de hora é de agora", [estado[@"timestamp"] doubleValue] >= antes - 1 && [estado[@"timestamp"] doubleValue] <= antes + 5, YES);
    conferirCadaChaveTemValor(estado, @[contadores, booleanos, ganchos, listas, concessao]);
    NSDictionary *concessaoComFalha = preencherConcessao(YES);
    conferirValores(@"concessão com falha", estadoGravadoPelaPonte(), concessaoComFalha);
    zerarEstadoDeTeste();
    for (NSUInteger i = 0; i < QUANTIDADE_DE(booleanosDoEstado); i++) booleanoLigadoSozinho(i);
    for (NSUInteger i = 0; i < QUANTIDADE_DE(ganchosProntosDoEstado); i++) ganchoProntoSozinho(i);
    zerarEstadoDeTeste();
}

static void padroesDoEstado(void) {
    g_observedAppIDs = [NSMutableSet set];
    g_allowedAppIDs = [NSSet set];
    g_graphClasses = [NSMutableSet set];
    NSDictionary *padroes = @{
        @"observedAppIDs": @[], @"allowedAppIDs": @[], @"graphClasses": @[], @"audioQueued": @0, @"audioSequence": @0,
        @"lastPhotoStreamSettings": @{}, @"lastTimeMachineFrame": @{}, @"lastCoordinatorState": @{}, @"lastGNRFrame": @{},
        @"photoRoute": @[], @"remoteQueuePortType": @"", @"lastCommitError": @"", @"sessions": @[], @"contextCount": @0,
        @"enabled": @NO, @"faulted": @NO, @"faultedGraphs": @0, @"expiresAt": @0, @"targetFPS": @5,
    };
    conferirValores(@"padrões sem nada preenchido", estadoGravadoPelaPonte(), padroes);
    zerarEstadoDeTeste();
}

struct SessaoDeTeste { BOOL video, foto, metadados, emExecucao, gravacao; };

static OBSBridgeContext *contextoDeTeste(struct SessaoDeTeste sessao) {
    OBSBridgeContext *contexto = [OBSBridgeContext new];
    contexto.videoConnected = sessao.video;
    contexto.stillConnected = sessao.foto;
    contexto.metadataConnected = sessao.metadados;
    contexto.running = sessao.emExecucao;
    contexto.masterSource = !sessao.video;
    contexto.frameRate = sessao.video ? 15 : 9;
    contexto.recordInput = sessao.gravacao ? @"entrada" : nil;
    return contexto;
}

static void guardarContextos(NSUInteger quantidade, OBSBridgeContext *contexto) {
    g_contexts = [NSMutableDictionary dictionary];
    for (NSUInteger i = 0; i < quantidade; i++) g_contexts[[NSValue valueWithPointer:(const void *)(uintptr_t)(i + 1)]] = contexto;
}

static NSDictionary *sessaoEsperada(struct SessaoDeTeste sessao, BOOL concessaoValida) {
    return @{@"video": @(sessao.video), @"still": @(sessao.foto), @"metadata": @(sessao.metadados),
             @"running": @(sessao.emExecucao && concessaoValida), @"master": @(!sessao.video),
             @"targetFPS": @(sessao.video ? 15 : 9), @"recordInputKnown": @(sessao.gravacao)};
}

static void conferirSessao(NSString *nome, struct SessaoDeTeste sessao, BOOL concessaoValida) {
    guardarContextos(1, contextoDeTeste(sessao));
    NSDictionary *estado = estadoGravadoPelaPonte();
    conferir(nome, [estado[@"sessions"] isEqual:@[sessaoEsperada(sessao, concessaoValida)]], YES);
}

static void sessoesDoEstado(void) {
    g_observedAppIDs = [NSMutableSet set];
    g_allowedAppIDs = [NSSet set];
    g_graphClasses = [NSMutableSet set];
    preencherConcessao(NO);
    conferirSessao(@"estado: sessão de vídeo, em execução e com gravação", (struct SessaoDeTeste){YES, NO, YES, YES, YES}, YES);
    conferirSessao(@"estado: sessão da foto, parada e sem gravação", (struct SessaoDeTeste){NO, YES, NO, NO, NO}, YES);
    preencherConcessao(YES);
    conferirSessao(@"estado: sessão em execução deixa de rodar sem concessão", (struct SessaoDeTeste){NO, YES, NO, YES, NO}, NO);
    preencherConcessao(NO);
    guardarContextos(5, contextoDeTeste((struct SessaoDeTeste){YES, YES, YES, YES, YES}));
    NSDictionary *estado = estadoGravadoPelaPonte();
    conferir(@"estado: no máximo 4 sessões, e contextCount com todos", [estado[@"sessions"] count] == 4 && [estado[@"contextCount"] isEqual:@5], YES);
    zerarEstadoDeTeste();
}

static void contratoDosValoresDoEstado(NSString *versao) {
    valoresDoEstado(versao);
    padroesDoEstado();
    sessoesDoEstado();
}
