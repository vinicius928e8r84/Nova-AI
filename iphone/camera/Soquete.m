#import "Ponte.h"

static BOOL hasSocketLength(NSString *path) {
    return path.length >= 12 && path.length <= 96;
}

static BOOL hasSocketDirectory(NSString *path) {
    return [path hasPrefix:@"/var/tmp/"] || [path hasPrefix:@"/var/run/"];
}

static BOOL hasNoPathEscape(NSString *path) {
    return ![path containsString:@".."] && ![path containsString:@"//"];
}

BOOL isCameraSocketPath(NSString *path) {
    if (![path isKindOfClass:[NSString class]]) return NO;
    if (!hasSocketLength(path)) return NO;
    if (!hasSocketDirectory(path)) return NO;
    return hasNoPathEscape(path);
}

static BOOL fillSocketAddress(struct sockaddr_un *address, NSString *socketPath) {
    memset(address, 0, sizeof(*address));
    address->sun_family = AF_UNIX;
    return strlcpy(address->sun_path, socketPath.UTF8String, sizeof(address->sun_path)) < sizeof(address->sun_path);
}

static void applyTimeout(int fd, NSTimeInterval timeout) {
    struct timeval tv;
    tv.tv_sec = (time_t)timeout;
    tv.tv_usec = (suseconds_t)((timeout - (NSTimeInterval)tv.tv_sec) * 1000000.0);
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
}

static int connectedSocket(NSString *socketPath, NSTimeInterval timeout) {
    int fd = socket(AF_UNIX, SOCK_STREAM, 0);
    if (fd < 0) return -1;
    struct sockaddr_un address;
    if (!fillSocketAddress(&address, socketPath)) {
        close(fd);
        return -1;
    }
    applyTimeout(fd, timeout);
    if (connect(fd, (struct sockaddr *)&address, sizeof(address)) != 0) {
        close(fd);
        return -1;
    }
    return fd;
}

static BOOL sendRequest(int fd, NSString *requestPath) {
    NSString *request = [NSString stringWithFormat:@"GET %@ HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\n\r\n", requestPath];
    NSData *payload = [request dataUsingEncoding:NSUTF8StringEncoding];
    if (payload.length == 0) return NO;
    return send(fd, payload.bytes, payload.length, 0) == (ssize_t)payload.length;
}

static NSData *receiveResponse(int fd, NSUInteger maxBytes) {
    NSMutableData *response = [NSMutableData data];
    uint8_t buffer[8192];
    while (response.length <= maxBytes + 4096) {
        ssize_t received = recv(fd, buffer, sizeof(buffer), 0);
        if (received <= 0) break;
        [response appendBytes:buffer length:(NSUInteger)received];
    }
    return response;
}

static BOOL isOkStatus(NSString *head) {
    return [head hasPrefix:@"HTTP/1.0 200"] || [head hasPrefix:@"HTTP/1.1 200"];
}

static NSData *bodyOfResponse(NSData *response, NSUInteger maxBytes) {
    NSRange separator = [response rangeOfData:[@"\r\n\r\n" dataUsingEncoding:NSUTF8StringEncoding]
                                      options:0 range:NSMakeRange(0, MIN(response.length, (NSUInteger)4096))];
    if (separator.location == NSNotFound) return nil;
    NSString *head = [[NSString alloc] initWithData:[response subdataWithRange:NSMakeRange(0, separator.location)]
                                           encoding:NSUTF8StringEncoding];
    if (!isOkStatus(head)) return nil;
    NSUInteger start = NSMaxRange(separator);
    NSData *body = [response subdataWithRange:NSMakeRange(start, response.length - start)];
    return body.length <= maxBytes ? body : nil;
}

NSData *httpGetOverUnix(NSString *socketPath, NSString *requestPath, NSTimeInterval timeout, NSUInteger maxBytes) {
    if (!isCameraSocketPath(socketPath)) return nil;
    if (requestPath.length == 0 || requestPath.length > 256) return nil;
    int fd = connectedSocket(socketPath, timeout);
    if (fd < 0) return nil;
    NSData *result = nil;
    if (sendRequest(fd, requestPath)) result = bodyOfResponse(receiveResponse(fd, maxBytes), maxBytes);
    close(fd);
    return result;
}
