package uz.hanyu.content;

import java.util.List;

/** Public representation of a roadmap stage. */
public record StageDto(
    int position,
    String code,
    String titleUz,
    String titleZh,
    String titlePinyin,
    String descriptionUz,
    Level level,
    List<String> topicsUz,
    List<String> milestonesUz) {

    public record Level(String code, String titleUz, String hskEquivalent) {
    }

    static StageDto from(LearningStage stage) {
        LearningLevel level = stage.getLevel();
        return new StageDto(
            stage.getPosition(),
            stage.getCode(),
            stage.getTitleUz(),
            stage.getTitleZh(),
            stage.getTitlePinyin(),
            stage.getDescriptionUz(),
            new Level(level.getCode(), level.getTitleUz(), level.getHskEquivalent()),
            List.copyOf(stage.getTopicsUz()),
            List.copyOf(stage.getMilestonesUz()));
    }
}
