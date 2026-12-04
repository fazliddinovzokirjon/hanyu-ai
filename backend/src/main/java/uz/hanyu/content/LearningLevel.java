package uz.hanyu.content;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "learning_levels")
public class LearningLevel {

    @Id
    @Column(length = 8)
    private String code;

    @Column(nullable = false)
    private short position;

    @Column(name = "title_uz", nullable = false)
    private String titleUz;

    @Column(name = "hsk_equivalent")
    private String hskEquivalent;

    protected LearningLevel() {
    }

    public String getCode() {
        return code;
    }

    public short getPosition() {
        return position;
    }

    public String getTitleUz() {
        return titleUz;
    }

    public String getHskEquivalent() {
        return hskEquivalent;
    }
}
