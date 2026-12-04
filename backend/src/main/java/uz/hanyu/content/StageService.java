package uz.hanyu.content;

import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.NotFoundException;

@Service
@Transactional(readOnly = true)
public class StageService {

    private final LearningStageRepository repository;

    public StageService(LearningStageRepository repository) {
        this.repository = repository;
    }

    public List<StageDto> listStages() {
        return repository.findAllByOrderByPositionAsc().stream().map(StageDto::from).toList();
    }

    public StageDto getStage(String code) {
        return repository.findByCode(code)
            .map(StageDto::from)
            .orElseThrow(() -> new NotFoundException("Stage not found: " + code));
    }
}
