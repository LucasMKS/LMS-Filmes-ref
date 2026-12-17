package com.lucasm.lmsfilmes.shared.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.LinkedBlockingQueue;

import static org.junit.jupiter.api.Assertions.*;

class LifeOsTransportTest {
    @Test void retriesUseTheSameIdentifierAndExistingLifeOsContract() throws Exception {
        var received = new LinkedBlockingQueue<Request>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/api/v1/media/internal/webhook", exchange -> {
            try (exchange) {
                var headers = exchange.getRequestHeaders();
                received.add(new Request(exchange.getRequestMethod(),headers.getFirst("X-Internal-Key"),
                        headers.getFirst("X-LMS-Event-Id"),headers.getFirst("Content-Type"),
                        new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
                exchange.sendResponseHeaders(received.size()==1 ? 503 : 204, -1);
            }
        });
        server.start();
        try {
            String base = "http://127.0.0.1:" + server.getAddress().getPort();
            var transport = new LifeOsTransport(base,"chave-de-teste",true);
            assertFalse(new LifeOsTransport(base,"",true).enabled());
            assertFalse(new LifeOsTransport(base,"chave-de-teste",false).enabled());
            String body = """
                    {"event":"SERIE_RATED","userId":"7","mediaType":"SERIES","mediaId":"42","rating":8.5,"rewatchCount":2}
                    """;
            var delivery = new LifeOsDelivery("7:SERIES:42",body);
            assertEquals(503,transport.send(delivery));
            assertEquals(204,transport.send(delivery));
            assertEquals(2,received.size());
            var first = received.remove();
            assertEquals(first,received.remove());
            assertEquals("POST",first.method());
            assertEquals("chave-de-teste",first.key());
            assertEquals(delivery.getEventId().toString(),first.eventId());
            assertTrue(first.contentType().startsWith("application/json"));
            var mapper = new ObjectMapper();
            assertEquals(mapper.readTree(body),mapper.readTree(first.body()));
        } finally {
            server.stop(0);
        }
    }

    private record Request(String method, String key, String eventId, String contentType, String body) {}
}
