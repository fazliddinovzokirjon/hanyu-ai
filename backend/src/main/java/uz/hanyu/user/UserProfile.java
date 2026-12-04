package uz.hanyu.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;
import uz.hanyu.content.LearningLevel;

@Entity
@Table(name = "user_profiles")
public class UserProfile {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "display_name", nullable = false, length = 60)
    private String displayName;

    @Column(name = "interface_language", nullable = false, length = 8)
    private String interfaceLanguage = "uz";

    @Column(nullable = false, length = 64)
    private String timezone;

    @Enumerated(EnumType.STRING)
    @Column(name = "learning_goal", nullable = false, length = 24)
    private LearningGoal learningGoal = LearningGoal.LIVE_IN_CHINA;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "current_level_code", nullable = false)
    private LearningLevel currentLevel;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected UserProfile() {
    }

    public UserProfile(UUID userId, String displayName, String timezone, LearningGoal goal, LearningLevel level) {
        this.userId = userId;
        this.displayName = displayName;
        this.timezone = timezone;
        this.learningGoal = goal;
        this.currentLevel = level;
    }

    public void update(String displayName, String interfaceLanguage, String timezone, LearningGoal goal) {
        this.displayName = displayName;
        this.interfaceLanguage = interfaceLanguage;
        this.timezone = timezone;
        this.learningGoal = goal;
    }

    public UUID getUserId() { return userId; }
    public String getDisplayName() { return displayName; }
    public String getInterfaceLanguage() { return interfaceLanguage; }
    public String getTimezone() { return timezone; }
    public LearningGoal getLearningGoal() { return learningGoal; }
    public LearningLevel getCurrentLevel() { return currentLevel; }
}
