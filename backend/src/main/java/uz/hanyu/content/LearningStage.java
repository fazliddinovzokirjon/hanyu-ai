package uz.hanyu.content;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** One of the five roadmap stages. Seeded by Flyway; read-only for the application. */
@Entity
@Table(name = "learning_stages")
public class LearningStage {

    @Id
    private Short id;

    @Column(name = "course_id", nullable = false)
    private UUID courseId;

    @Column(nullable = false)
    private short position;

    @Column(nullable = false, unique = true)
    private String code;

    @Column(name = "title_uz", nullable = false)
    private String titleUz;

    @Column(name = "title_zh", nullable = false)
    private String titleZh;

    @Column(name = "title_pinyin", nullable = false)
    private String titlePinyin;

    @Column(name = "description_uz", nullable = false, columnDefinition = "text")
    private String descriptionUz;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "level_code", nullable = false)
    private LearningLevel level;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "topics_uz", nullable = false, columnDefinition = "jsonb")
    private List<String> topicsUz;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "milestones_uz", nullable = false, columnDefinition = "jsonb")
    private List<String> milestonesUz;

    @Column(name = "created_at", nullable = false, insertable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false, insertable = false, updatable = false)
    private Instant updatedAt;

    protected LearningStage() {
    }

    public Short getId() {
        return id;
    }

    public UUID getCourseId() {
        return courseId;
    }

    public short getPosition() {
        return position;
    }

    public String getCode() {
        return code;
    }

    public String getTitleUz() {
        return titleUz;
    }

    public String getTitleZh() {
        return titleZh;
    }

    public String getTitlePinyin() {
        return titlePinyin;
    }

    public String getDescriptionUz() {
        return descriptionUz;
    }

    public LearningLevel getLevel() {
        return level;
    }

    public List<String> getTopicsUz() {
        return topicsUz;
    }

    public List<String> getMilestonesUz() {
        return milestonesUz;
    }
}
