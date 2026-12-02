#import "Ponte.h"

static NSString *const kStatus = @"/var/tmp/obs-graph-bridge-status.json";

static NSArray *estadoDasSessoes(void) {
    NSMutableArray *sessions = [NSMutableArray array];
    for (OBSBridgeContext *ctx in g_contexts.allValues) {
        if (sessions.count >= 4) break;
        [sessions addObject:@{@"video":@(ctx.videoConnected), @"still":@(ctx.stillConnected),
                              @"metadata":@(ctx.metadataConnected), @"running":@(ctx.running && leaseValid()),
                              @"master":@(ctx.masterSource), @"targetFPS":@(ctx.frameRate),
                              @"recordInputKnown":@(ctx.recordInput != nil)}];
    }
    return sessions;
}

static NSDictionary *estadoDaIdentidade(void) {
    return @{
        @"version":@"0.1-41", @"pid":@([NSProcessInfo processInfo].processIdentifier),
        @"timestamp":@([[NSDate date] timeIntervalSince1970]),
        @"observedAppIDs":g_observedAppIDs.allObjects,
        @"allowedAppIDs":g_allowedAppIDs.allObjects,
        @"graphClasses":g_graphClasses.allObjects
    };
}

static NSDictionary *estadoDoAudio(void) {
    return @{
        @"audioInjection":@(g_audioInjection), @"audioQueued":@(g_audioPackets.count),
        @"audioSequence":@(g_audioSequence), @"audioReplaced":@(g_audioReplaced),
        @"audioDropped":@(g_audioDropped), @"audioFetchFailures":@(g_audioFetchFailures),
        @"audioPcmReplaced":@(g_pcmSubstituido), @"audioPcmSilenced":@(g_pcmSilenciado), @"audioPcmUnreplaced":@(g_pcmNaoTrocado),
        @"audioPcmFetchFailures":@(g_pcmFalhasDeBusca)
    };
}

static NSDictionary *estadoDaGravacao(void) {
    return @{
        @"directRecording":@(g_directRecording), @"recordConnections":@(g_recordConnections),
        @"videoInjection":@(g_videoInjection), @"compressorImageSamples":@(g_compressorImageSamples),
        @"compressorControlSamples":@(g_compressorControlSamples),
        @"emittedRecord":@(g_emittedRecord),
        @"minimumBufferBudgets":@(g_minimumBufferBudgets)
    };
}

static NSDictionary *estadoDoPreparoDaFoto(void) {
    return @{
        @"photoPrepareBypass":@(g_photoPrepareBypass), @"photoPrepareBypasses":@(g_photoPrepareBypasses),
        @"photoPrepareHookReady":@(g_originalDevicePrepare != NULL),
        @"photoStillHookReady":@(g_originalStreamPrepareStill != NULL),
        @"photoStillRequests":@(g_photoStillRequests),
        @"lastPhotoStreamSettings":g_lastPhotoStreamSettings ?: @{}
    };
}

static NSDictionary *estadoDaMaquinaDoTempoDaFoto(void) {
    return @{
        @"photoPortRemapHookReady":@(g_originalTimeMachineRender != NULL),
        @"photoPortRemaps":@(g_photoPortRemaps),
        @"lastTimeMachineFrame":g_lastTimeMachineFrame ?: @{},
        @"photoTimeMachineHandleHookReady":@(g_originalTimeMachineHandle != NULL),
        @"photoTimeMachineHandles":@(g_photoTimeMachineHandles),
        @"photoTimeMachineOutputEmits":@(g_photoTimeMachineOutputEmits),
        @"photoTimeMachineCompleteChecks":@(g_photoTimeMachineCompleteChecks),
        @"photoTimeMachineCompleteTrue":@(g_photoTimeMachineCompleteTrue),
        @"photoTimeMachineConnectionsResumed":@(g_photoTimeMachineConnectionsResumed)
    };
}

static NSDictionary *estadoDoCoordenadorDaFoto(void) {
    return @{
        @"photoCoordinatorRenderHookReady":@(g_originalCoordinatorRender != NULL),
        @"photoCoordinatorRenders":@(g_photoCoordinatorRenders),
        @"photoSyntheticWillCaptures":@(g_photoSyntheticWillCaptures),
        @"photoSyntheticCompletions":@(g_photoSyntheticCompletions),
        @"photoCoordinatorOutputEmits":@(g_photoCoordinatorOutputEmits),
        @"lastCoordinatorState":g_lastCoordinatorState ?: @{},
        @"photoRoute":g_photoRoute ?: @[],
        @"photoGNRHookReady":@(g_originalGNRRender != NULL),
        @"photoGNRBypasses":@(g_photoGNRBypasses),
        @"lastGNRFrame":g_lastGNRFrame ?: @{}
    };
}

static NSDictionary *estadoDaConcessao(void) {
    return @{
        @"continuous":@(g_continuous), @"targetFPS":@(g_frameRate),
        @"previewOnly":@(g_previewOnly),
        @"hooksReady":@(g_hooksReady), @"enabled":@(leaseValid()), @"faulted":@(g_faulted),
        @"faultedGraphs":@(g_grafosComFalha.count), @"faultsCleared":@(g_faultsCleared),
        @"expiresAt":@(g_expires)
    };
}

static NSDictionary *estadoDoGrafo(void) {
    return @{
        @"redirected":@(g_redirected), @"suppressedStarts":@(g_suppressedStarts),
        @"emittedVideo":@(g_emittedVideo), @"emittedStill":@(g_emittedStill),
        @"fetchFailures":@(g_fetchFailures), @"graphStarts":@(g_graphStarts),
        @"graphStartFailures":@(g_graphStartFailures), @"graphStops":@(g_graphStops),
        @"contextLimitHits":@(g_contextLimitHits), @"contextCount":@(g_contexts.count),
        @"startHookDispatchMisses":@(g_startHookDispatchMisses),
        @"graphCommits":@(g_graphCommits), @"graphCommitFailures":@(g_graphCommitFailures),
        @"connectionsResumed":@(g_connectionsResumed),
        @"graphStopsSkipped":@(g_graphStopsSkipped), @"graphsReleased":@(g_graphsReleased),
        @"lastCommitError":g_lastCommitError ?: @""
    };
}

static NSDictionary *estadoDaFilaRemota(void) {
    return @{
        @"remoteQueueRenders":@(g_remoteQueueRenders), @"remoteQueuePortRemaps":@(g_remoteQueuePortRemaps),
        @"remoteQueueRenderFailures":@(g_remoteQueueRenderFailures),
        @"forgottenGraphRenders":@(g_forgottenGraphRenders),
        @"remoteQueuePortType":g_remoteQueuePortType ?: @""
    };
}

static NSDictionary *(*const partesDoEstado[])(void) = {
    estadoDaIdentidade, estadoDoAudio, estadoDaGravacao, estadoDoPreparoDaFoto, estadoDaMaquinaDoTempoDaFoto,
    estadoDoCoordenadorDaFoto, estadoDaConcessao, estadoDoGrafo, estadoDaFilaRemota
};

static NSDictionary *estadoCompleto(void) {
    NSMutableDictionary *status = [NSMutableDictionary new];
    for (size_t i = 0; i < sizeof(partesDoEstado) / sizeof(partesDoEstado[0]); i++) {
        NSDictionary *parte = partesDoEstado[i]();
        for (NSString *chave in parte) status[chave] = parte[chave];
    }
    status[@"sessions"] = estadoDasSessoes();
    return status;
}

void saveStatus(void) {
    [g_lock lock];
    NSDictionary *status = estadoCompleto();
    [g_lock unlock];
    NSData *json = [NSJSONSerialization dataWithJSONObject:status options:NSJSONWritingPrettyPrinted error:nil];
    [json writeToFile:kStatus options:NSDataWritingAtomic error:nil];
}
