package com.lucasm.lmsfilmes.modules.rating.controller;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.modules.rating.dto.RetrospectiveDTO;
import com.lucasm.lmsfilmes.modules.rating.service.RetrospectiveService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class RetrospectiveController {
    private final RetrospectiveService service;

    @GetMapping("/rate/dashboard/retrospective")
    public ResponseEntity<RetrospectiveDTO> get(Authentication account, @RequestParam(required = false) String year) {
        if (year != null && !year.matches("[0-9]{4}")) throw new InputValidationException("Ano inválido.");
        var data = service.get(account.getName(), year == null ? null : Integer.valueOf(year));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
    }
}
