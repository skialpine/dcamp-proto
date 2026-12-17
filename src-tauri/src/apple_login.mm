#import <AuthenticationServices/AuthenticationServices.h>
#import <CommonCrypto/CommonDigest.h>
#import <WebKit/WebKit.h>
#import <Security/Security.h>

static NSString *const site = @"https://decentespresso.com";
static NSSet<NSString *> *languageHosts;

BOOL dcampLoginOriginAllowed(NSString *origin) {
    if ([origin isEqual:site]) return YES;
    NSURL *url = [NSURL URLWithString:origin];
    return url.host.length && [languageHosts containsObject:url.host] &&
        [origin isEqual:[@"https://" stringByAppendingString:url.host]];
}

static NSString *const uploadKey = @"dcampUploadId";
typedef void (^Reply)(id, NSString *);

static NSString *base64URL(NSData *bytes) {
    NSString *value = [bytes base64EncodedStringWithOptions:0];
    value = [value stringByReplacingOccurrencesOfString:@"+" withString:@"-"];
    value = [value stringByReplacingOccurrencesOfString:@"/" withString:@"_"];
    return [value stringByReplacingOccurrencesOfString:@"=" withString:@""];
}

static NSString *form(NSDictionary *fields) {
    NSMutableArray *pairs = [NSMutableArray array];
    for (NSString *key in fields) {
        NSString *value = [fields[key] stringByAddingPercentEncodingWithAllowedCharacters:NSCharacterSet.alphanumericCharacterSet];
        [pairs addObject:[NSString stringWithFormat:@"%@=%@", key, value]];
    }
    return [pairs componentsJoinedByString:@"&"];
}

static NSMutableDictionary *credentialQuery(void) {
    return [@{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,
              (__bridge id)kSecAttrService:NSBundle.mainBundle.bundleIdentifier,
              (__bridge id)kSecAttrAccount:@"dcamp-browser-login"} mutableCopy];
}

// A failed Keychain deletion must never revive a signed-out account.
static NSString *const deletionPending = @"dcampLoginDeletionPending";

static NSString *readToken(OSStatus &status) {
    status = errSecItemNotFound;
    if ([NSUserDefaults.standardUserDefaults boolForKey:deletionPending]) return nil;
    NSMutableDictionary *query = credentialQuery();
    query[(__bridge id)kSecReturnData] = @YES;
    CFTypeRef value = nullptr;
    status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &value);
    if (status != errSecSuccess) return nil;
    return [[NSString alloc] initWithData:CFBridgingRelease(value) encoding:NSUTF8StringEncoding];
}

NSString *dcampStoredLoginToken(void) {
    OSStatus status;
    return readToken(status);
}

static BOOL storeToken(NSString *token) {
    NSMutableDictionary *query = credentialQuery();
    if (!token) {
        OSStatus status = SecItemDelete((__bridge CFDictionaryRef)query);
        BOOL deleted = status == errSecSuccess || status == errSecItemNotFound;
        [NSUserDefaults.standardUserDefaults setBool:!deleted forKey:deletionPending];
        return deleted;
    }
    NSDictionary *fields = @{(__bridge id)kSecValueData:[token dataUsingEncoding:NSUTF8StringEncoding],
                             (__bridge id)kSecAttrAccessible:(__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly};
    OSStatus status = SecItemUpdate((__bridge CFDictionaryRef)query, (__bridge CFDictionaryRef)fields);
    if (status != errSecItemNotFound) return status == errSecSuccess;
    [query addEntriesFromDictionary:fields];
    return SecItemAdd((__bridge CFDictionaryRef)query, nullptr) == errSecSuccess;
}

API_AVAILABLE(macos(11.0), ios(14.0))
@interface DcampLogin : NSObject <WKScriptMessageHandlerWithReply, ASWebAuthenticationPresentationContextProviding, NSURLSessionTaskDelegate>
@property(nonatomic, weak) WKWebView *view;
@property(nonatomic, strong) ASWebAuthenticationSession *login;
@property(nonatomic, copy) NSString *token;
@end

@implementation DcampLogin
- (ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession *)session {
    return self.view.window;
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
 willPerformHTTPRedirection:(NSHTTPURLResponse *)response newRequest:(NSURLRequest *)request
 completionHandler:(void (^)(NSURLRequest *))completion {
    completion(nil);
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task
 didSendBodyData:(int64_t)bytesSent totalBytesSent:(int64_t)loaded totalBytesExpectedToSend:(int64_t)total {
    long long uploadId = task.taskDescription.longLongValue;
    if (uploadId <= 0 || loaded < 0 || loaded > total || total <= 0 ||
        ![self.view.URL.absoluteString hasPrefix:[NSString stringWithFormat:@"https://%@/dcamp/", task.originalRequest.URL.host]]) return;
    NSString *script = [NSString stringWithFormat:
        @"window.dispatchEvent(new CustomEvent(\"dcamp-upload-progress\",{detail:{id:%lld,loaded:%lld,total:%lld}}))",
        uploadId, loaded, total];
    [self.view evaluateJavaScript:script completionHandler:nil];
}

- (void)send:(NSMutableURLRequest *)request complete:(void (^)(NSData *, NSInteger))complete {
    NSURLSessionConfiguration *config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    // Match push.js's deadline when the browser transport is bypassed.
    NSString *query = request.URL.query;
    if ([query isEqual:@"action=push_register"] || [query isEqual:@"action=push_unregister"])
        config.timeoutIntervalForResource = 4;
    config.HTTPCookieStorage = nil;
    config.URLCredentialStorage = nil;
    config.URLCache = nil;
    NSURLSession *session = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:NSOperationQueue.mainQueue];
    auto finish = ^(NSData *data, NSURLResponse *response, NSError *error) {
        complete(data, error ? 0 : [(NSHTTPURLResponse *)response statusCode]);
    };
    NSNumber *uploadId = [NSURLProtocol propertyForKey:uploadKey inRequest:request];
    if (uploadId) {
        NSData *bytes = request.HTTPBody;
        request.HTTPBody = nil;
        NSURLSessionUploadTask *task = [session uploadTaskWithRequest:request fromData:bytes completionHandler:finish];
        task.taskDescription = uploadId.stringValue;
        [task resume];
    } else {
        [[session dataTaskWithRequest:request completionHandler:finish] resume];
    }
    [session finishTasksAndInvalidate];
}

- (void)authorize:(Reply)reply {
    if (self.login || !self.view.window) return reply(nil, @"Sign-in unavailable");
    NSMutableData *bytes = [NSMutableData dataWithLength:32];
    if (SecRandomCopyBytes(kSecRandomDefault, bytes.length, bytes.mutableBytes)) return reply(nil, @"Sign-in unavailable");
    NSString *verifier = base64URL(bytes);
    unsigned char digest[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(verifier.UTF8String, (CC_LONG)verifier.length, digest);
    NSString *state = NSUUID.UUID.UUIDString;
    NSDictionary *client = @{@"client_id":@"dcamp-ios", @"redirect_uri":@"dcamp://auth"};
    NSMutableDictionary *params = client.mutableCopy;
    [params addEntriesFromDictionary:@{@"state":state, @"response_type":@"code", @"code_challenge_method":@"S256",
        @"code_challenge":base64URL([NSData dataWithBytes:digest length:sizeof(digest)])}];
    NSURL *url = [NSURL URLWithString:[NSString stringWithFormat:@"%@/support/oauth2/authorize?%@", site, form(params)]];
    self.login = [[ASWebAuthenticationSession alloc] initWithURL:url callbackURLScheme:@"dcamp"
        completionHandler:^(NSURL *callback, NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            self.login = nil;
            if (error || !callback) return reply(@NO, nil);
            NSURLComponents *parts = [NSURLComponents componentsWithURL:callback resolvingAgainstBaseURL:NO];
            NSArray *items = parts.queryItems;
            parts.query = nil;
            NSString *code = nil;
            BOOL matched = NO;
            for (NSURLQueryItem *item in items) {
                if ([item.name isEqual:@"state"]) {
                    if (matched || ![item.value isEqual:state]) return reply(nil, @"Invalid callback");
                    matched = YES;
                } else if ([item.name isEqual:@"code"]) {
                    if (code || !item.value.length) return reply(nil, @"Invalid callback");
                    code = item.value;
                } else if ([item.name isEqual:@"error"]) return reply(nil, @"Sign-in failed");
            }
            if (!matched || !code || ![parts.string isEqual:client[@"redirect_uri"]]) return reply(nil, @"Invalid callback");
            NSMutableDictionary *fields = client.mutableCopy;
            [fields addEntriesFromDictionary:@{@"code":code, @"code_verifier":verifier,
                @"grant_type":@"authorization_code", @"device_id":NSUUID.UUID.UUIDString}];
            NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:
                [NSURL URLWithString:[site stringByAppendingString:@"/support/oauth2/token"]]];
            req.HTTPMethod = @"POST";
            req.HTTPBody = [form(fields) dataUsingEncoding:NSUTF8StringEncoding];
            [req setValue:@"application/x-www-form-urlencoded" forHTTPHeaderField:@"Content-Type"];
            [self send:req complete:^(NSData *data, NSInteger status) {
                id result = status == 200 && data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nullptr] : nil;
                id token = [result isKindOfClass:NSDictionary.class] ? result[@"access_token"] : nil;
                if (![token isKindOfClass:NSString.class] || ![token length]) return reply(nil, @"Sign-in failed");
                if (!storeToken(token)) return reply(nil, @"Could not save sign-in");
                [NSUserDefaults.standardUserDefaults removeObjectForKey:deletionPending];
                self.token = token;
                reply(@YES, nil);
            }];
        });
    }];
    self.login.presentationContextProvider = self;
    if (![self.login start]) { self.login = nil; reply(nil, @"Cannot open browser"); }
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message
 replyHandler:(Reply)reply {
    WKSecurityOrigin *source = message.frameInfo.securityOrigin;
    NSURL *url = self.view.URL;
    NSString *origin = [NSString stringWithFormat:@"https://%@", source.host];
    if (!message.frameInfo.mainFrame || ![source.protocol isEqual:@"https"] || !dcampLoginOriginAllowed(origin) ||
        (source.port && source.port != 443) || ![url.absoluteString hasPrefix:[origin stringByAppendingString:@"/dcamp/"]])
        return reply(nil, @"Unavailable");
    if ([message.body isEqual:@"hasSession"]) return reply(@(dcampStoredLoginToken().length > 0), nil);
    if ([message.body isEqual:@"login"]) return [self authorize:reply];
    if ([message.body isEqual:@"forget"]) {
        self.token = nil;
        return reply(@(storeToken(nil)), nil);
    }
    if (!self.token) {
        OSStatus status;
        self.token = readToken(status);
        if (!self.token) return reply(nil, status == errSecItemNotFound
            ? @"Signed out" : @"Cannot read saved sign-in. Unlock the device and retry.");
    }
    if (![message.body isKindOfClass:NSDictionary.class]) return reply(nil, @"Invalid request");
    NSString *query = message.body[@"query"], *body = message.body[@"body"];
    if (![query isKindOfClass:NSString.class] || (body && ![body isKindOfClass:NSString.class]))
        return reply(nil, @"Invalid request");
    NSURLComponents *target = [NSURLComponents componentsWithString:[origin stringByAppendingString:@"/support/dcamp/api.adp"]];
    if (query.length) {
        if ([query containsString:@"#"] || [query containsString:@"?"] || !query.stringByRemovingPercentEncoding)
            return reply(nil, @"Invalid query");
        target = [NSURLComponents componentsWithString:[target.string stringByAppendingFormat:@"?%@", query]];
    }
    if (!target.URL) return reply(nil, @"Invalid request");
    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:target.URL];
    BOOL logout = [query isEqual:@"action=auth_logout"] && body;
    NSString *token = self.token;
    BOOL deleted = YES;
    if (logout) {
        deleted = storeToken(nil);
        self.token = nil;
        req.URL = [NSURL URLWithString:[site stringByAppendingString:@"/support/dcamp/api.adp"]];
        body = @"action=token_revoke&client=native";
        req.timeoutInterval = 5;
    }
    NSString *multipart = message.body[@"multipart"];
    if (multipart) {
        NSNumber *uploadId = message.body[@"uploadId"];
        if (![uploadId isKindOfClass:NSNumber.class] ||
            CFGetTypeID((__bridge CFTypeRef)uploadId) == CFBooleanGetTypeID() ||
            uploadId.longLongValue <= 0 || uploadId.longLongValue > 9007199254740991LL ||
            ![uploadId isEqualToNumber:@(uploadId.longLongValue)])
            return reply(nil, @"Invalid attachment");
        [NSURLProtocol setProperty:@(uploadId.longLongValue) forKey:uploadKey inRequest:req];
        NSString *type = message.body[@"contentType"];
        NSString *prefix = @"multipart/form-data; boundary=";
        if (body || query.length || ![multipart isKindOfClass:NSString.class] ||
            ![type isKindOfClass:NSString.class] || ![type hasPrefix:prefix] ||
            type.length <= prefix.length || type.length > prefix.length + 70 ||
            [type rangeOfCharacterFromSet:NSCharacterSet.newlineCharacterSet].location != NSNotFound)
            return reply(nil, @"Invalid attachment");
        NSData *bytes = [[NSData alloc] initWithBase64EncodedString:multipart options:0];
        if (!bytes.length) return reply(nil, @"Invalid attachment");
        req.HTTPMethod = @"POST";
        req.HTTPBody = bytes;
        [req setValue:type forHTTPHeaderField:@"Content-Type"];
    } else if (body) {
        req.HTTPMethod = @"POST";
        req.HTTPBody = [body dataUsingEncoding:NSUTF8StringEncoding];
        [req setValue:@"application/x-www-form-urlencoded" forHTTPHeaderField:@"Content-Type"];
    }
    [req setValue:[@"Bearer " stringByAppendingString:token] forHTTPHeaderField:@"Authorization"];
    [self send:req complete:^(NSData *data, NSInteger status) {
        if (!deleted) return reply(nil, @"Could not delete saved sign-in");
        if ((!logout && self.token != token) || !status) return reply(nil, @"Request failed");
        if (status == 401) {
            if (!logout) {
                self.token = nil;
                storeToken(nil);
            }
            return reply(@{@"status":@401, @"text":@""}, nil);
        }
        NSString *text = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"";
        if (!text || [text containsString:token]) return reply(nil, @"Invalid response");
        reply(@{@"status":@(status), @"text":text}, nil);
    }];
}
@end

extern "C" void dcamp_apple_login(void *ptr, const char *languages) {
    if (@available(macOS 11.0, iOS 14.0, *)) {
        languageHosts = [NSSet setWithArray:[@(languages) componentsSeparatedByString:@","]];
        WKWebView *view = (__bridge WKWebView *)ptr;
        DcampLogin *handler = [DcampLogin new];
        handler.view = view;
        [view.configuration.userContentController addScriptMessageHandlerWithReply:handler
            contentWorld:WKContentWorld.pageWorld name:@"dcampLogin"];
    }
}
