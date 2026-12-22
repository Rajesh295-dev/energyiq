package com.energyiq.core.campus;

import com.energyiq.core.common.Provenance;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.OffsetDateTime;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "campus")
public class CampusEntity {
    @Id
    @Column(length = 64, nullable = false)
    private String id;

    @Column(length = 120, nullable = false)
    private String name;

    @Column(name = "is_fictional", nullable = false)
    private boolean isFictional;

    @Enumerated(EnumType.STRING)
    @Column(length = 32, nullable = false)
    private Provenance provenance;

    @Column(length = 64, nullable = false)
    private String timezone;

    @JdbcTypeCode(SqlTypes.CHAR)
    @Column(name = "currency_code", length = 3, nullable = false)
    private String currencyCode;

    @Column(name = "canvas_width", nullable = false)
    private int canvasWidth;

    @Column(name = "canvas_height", nullable = false)
    private int canvasHeight;

    @Column(name = "schema_version", length = 16, nullable = false)
    private String schemaVersion;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    protected CampusEntity() {}

    public String getId() { return id; }
    public String getName() { return name; }
    public boolean isFictional() { return isFictional; }
    public Provenance getProvenance() { return provenance; }
    public String getTimezone() { return timezone; }
    public String getCurrencyCode() { return currencyCode; }
    public int getCanvasWidth() { return canvasWidth; }
    public int getCanvasHeight() { return canvasHeight; }
    public String getSchemaVersion() { return schemaVersion; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
