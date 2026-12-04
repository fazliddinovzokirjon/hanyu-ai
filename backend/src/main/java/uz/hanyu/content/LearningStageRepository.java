package uz.hanyu.content;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LearningStageRepository extends JpaRepository<LearningStage, Short> {

    @EntityGraph(attributePaths = "level")
    List<LearningStage> findAllByOrderByPositionAsc();

    @EntityGraph(attributePaths = "level")
    Optional<LearningStage> findByCode(String code);
}
