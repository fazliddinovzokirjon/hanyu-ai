package uz.hanyu.content;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import uz.hanyu.support.IntegrationTest;

@IntegrationTest
class StageApiIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Test
    void listsFiveStagesInRoadmapOrderWithUzbekContent() throws Exception {
        mvc.perform(get("/api/v1/stages"))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", containsString("max-age=600")))
            .andExpect(jsonPath("$", hasSize(5)))
            .andExpect(jsonPath("$[0].position").value(1))
            .andExpect(jsonPath("$[0].code").value("absolute-beginner"))
            .andExpect(jsonPath("$[0].titleUz").value("Mutlaq boshlangʻich"))
            .andExpect(jsonPath("$[0].titleZh").value("入门"))
            .andExpect(jsonPath("$[0].titlePinyin").value("rùmén"))
            .andExpect(jsonPath("$[0].level.code").value("A0"))
            .andExpect(jsonPath("$[0].topicsUz", hasSize(10)))
            .andExpect(jsonPath("$[2].code").value("living-in-china"))
            .andExpect(jsonPath("$[4].position").value(5))
            .andExpect(jsonPath("$[4].level.code").value("B2"));
    }

    @Test
    void returnsSingleStageByCode() throws Exception {
        mvc.perform(get("/api/v1/stages/living-in-china"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.titleZh").value("在中国生活"))
            .andExpect(jsonPath("$.milestonesUz", hasSize(3)));
    }

    @Test
    void unknownStageYieldsProblemDetail404() throws Exception {
        mvc.perform(get("/api/v1/stages/does-not-exist"))
            .andExpect(status().isNotFound())
            .andExpect(header().string("Content-Type", containsString(MediaType.APPLICATION_PROBLEM_JSON_VALUE)))
            .andExpect(jsonPath("$.code").value("NOT_FOUND"))
            .andExpect(jsonPath("$.status").value(404))
            .andExpect(jsonPath("$.requestId", notNullValue()));
    }

    @Test
    void invalidStageCodeYieldsValidationError() throws Exception {
        mvc.perform(get("/api/v1/stages/BAD_CODE!"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
    }
}
