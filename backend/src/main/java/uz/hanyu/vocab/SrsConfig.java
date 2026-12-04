package uz.hanyu.vocab;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import uz.hanyu.vocab.srs.Fsrs;

@Configuration
@EnableConfigurationProperties(SrsProperties.class)
public class SrsConfig {

    @Bean
    Fsrs fsrs(SrsProperties p) {
        return new Fsrs(Fsrs.DEFAULT_PARAMETERS, p.desiredRetention(), p.learningSteps(), p.relearningSteps(),
            p.maximumInterval(), p.fuzz());
    }
}
