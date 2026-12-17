package com.lucasm.lmsfilmes.modules.rating.controller;

import com.lucasm.lmsfilmes.core.exception.InputValidationException;
import com.lucasm.lmsfilmes.modules.rating.dto.HistoryPageDTO;
import com.lucasm.lmsfilmes.modules.rating.service.HistoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class HistoryController {
    private final HistoryService history;

    @GetMapping("/rate/dashboard/history")
    public HistoryPageDTO getHistory(Authentication authentication,
                                     @RequestParam(required = false) String year,
                                     @RequestParam(defaultValue = "all") String type,
                                     @RequestParam(required = false) String cursor) {
        if (year != null && !year.matches("[0-9]{4}")) throw new InputValidationException("Ano inválido.");
        return history.getHistory(authentication.getName(), year == null ? null : Integer.valueOf(year), type, cursor);
    }
}
