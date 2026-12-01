package com.devpulse.privacy;

import com.devpulse.support.MigratedSchemaTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@MigratedSchemaTest
@TestPropertySource(properties = {
        "app.analytics.opening-detail-retention=36h",
        "app.analytics.opening-detail-cleanup-cron=-",
        "ai.base-url=", "ai.api-key=", "ai.model="
})
class DataProcessingOverviewApiTest {

    @Autowired private WebApplicationContext context;

    @Test
    void guestReadsTheEffectiveSpringConfiguration() throws Exception {
        var mvc = MockMvcBuilders.webAppContextSetup(context).apply(springSecurity()).build();

        mvc.perform(get("/privacy/data-processing"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().doesNotExist("Set-Cookie"))
                .andExpect(jsonPath("$.schemaVersion").value(1))
                .andExpect(jsonPath("$.openingDetails.detailRetention").value("PT36H"))
                .andExpect(jsonPath("$.openingDetails.scheduledCleanupEnabled").value(false))
                .andExpect(jsonPath("$.tagProviderConfigured").value(false));

        mvc.perform(head("/privacy/data-processing"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"));
    }
}
