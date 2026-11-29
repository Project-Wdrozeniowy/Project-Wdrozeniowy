package com.devpulse.analytics.controller;

import com.devpulse.support.MigratedSchemaTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@MigratedSchemaTest
@Transactional
class PublicProfileAnalyticsApiTest {
    private static final String SUMMARY = "/analytics/public/profiles/{username}/summary";

    @Autowired private WebApplicationContext context;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void guestAndOtherAccountOnlyReceivePublishedAnalyticsForActiveOwners() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();
        insertAccount("visibility-alice");
        insertAccount("visibility-bob");

        String unavailable = mvc.perform(get(SUMMARY, "visibility-missing"))
                .andExpect(status().isNotFound())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andReturn().getResponse().getContentAsString();
        mvc.perform(get(SUMMARY, "visibility-alice").with(user("visibility-bob")))
                .andExpect(status().isNotFound())
                .andExpect(content().json(unavailable));

        jdbc.update("UPDATE users SET analytics_summary_public = true WHERE username = 'visibility-alice'");
        mvc.perform(get(SUMMARY, "visibility-alice"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().doesNotExist(HttpHeaders.ETAG))
                .andExpect(header().doesNotExist(HttpHeaders.LAST_MODIFIED))
                .andExpect(jsonPath("$.period").value("7d"))
                .andExpect(jsonPath("$.postCount").value(0))
                .andExpect(jsonPath("$.commentCount").value(0));

        jdbc.update("UPDATE users SET status = 'DEACTIVATED' WHERE username = 'visibility-alice'");
        mvc.perform(get(SUMMARY, "visibility-alice"))
                .andExpect(status().isNotFound())
                .andExpect(content().json(unavailable));
        mvc.perform(head(SUMMARY, "visibility-alice"))
                .andExpect(status().isNotFound())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"));
    }

    private void insertAccount(String username) {
        jdbc.update("INSERT INTO users (username,email,password_hash) VALUES (?,?,'hash')",
                username, username + "@example.test");
    }
}
