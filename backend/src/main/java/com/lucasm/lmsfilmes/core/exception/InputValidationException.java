package com.lucasm.lmsfilmes.core.exception;

/** Mensagem de validação escrita para o usuário, sem conteúdo da requisição. */
public class InputValidationException extends IllegalArgumentException {
    public InputValidationException(String message) {
        super(message);
    }
}
