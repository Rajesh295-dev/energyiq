package com.energyiq.core.security;

import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

class PublicVisitorSessionAdmissionTest {
    @Test
    void boundsSuccessfulSessionIssuancePerMinute() {
        var service = new VisitorSessionAuthService(true);
        for (int i = 0; i < 30; i++) {
            assertNotNull(service.issueSession(null).sessionToken());
        }
        var rejected = assertThrows(ResponseStatusException.class, () -> service.issueSession(null));
        assertEquals(429, rejected.getStatusCode().value());
    }

    @Test
    void concurrentRequestsCannotReplaceAnActiveSessionCredential() throws Exception {
        var service = new VisitorSessionAuthService(true);
        var start = new CountDownLatch(1);
        Callable<Object> attempt = () -> {
            start.await();
            try {
                return service.issueSession("visitor-test-1");
            } catch (ResponseStatusException ex) {
                return ex;
            }
        };
        try (var executor = Executors.newFixedThreadPool(2)) {
            var a = executor.submit(attempt);
            var b = executor.submit(attempt);
            start.countDown();
            Object first = a.get(5, TimeUnit.SECONDS);
            Object second = b.get(5, TimeUnit.SECONDS);
            Object issued = first instanceof VisitorSessionAuthService.IssuedSession ? first : second;
            Object rejected = issued == first ? second : first;
            var session = assertInstanceOf(VisitorSessionAuthService.IssuedSession.class, issued);
            assertEquals(409, assertInstanceOf(ResponseStatusException.class, rejected).getStatusCode().value());
            assertDoesNotThrow(() -> service.verifyAccessIfRegistered(session.sessionId(), session.sessionToken(), "test"));
        }
    }
}
