package com.lucasm.lmsfilmes;

import com.lucasm.lmsfilmes.core.exception.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class ApiErrorsTest {
    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    @Test void internalDetailsStayOutOfApiResponses() {
        var unexpected = handler.handleGeneral(new IllegalStateException("detalhe interno"),
                new MockHttpServletRequest("GET","/test"),new MockHttpServletResponse());
        var upstream = handler.handleTmdbApi(new TmdbApiException("detalhe interno"));
        assertEquals(500,unexpected.getStatusCode().value());
        assertEquals(502,upstream.getStatusCode().value());
        assertFalse(unexpected.getBody().toString().contains("detalhe interno"));
        assertFalse(upstream.getBody().toString().contains("detalhe interno"));
    }

    @Test void validationMessagesRemainActionable() {
        var validation = handler.handleInput(new InputValidationException("E-mail inválido"));
        assertEquals(400,validation.getStatusCode().value());
        assertEquals("E-mail inválido",validation.getBody().get("message"));
    }
}
