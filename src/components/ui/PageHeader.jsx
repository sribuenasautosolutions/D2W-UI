import "./ui.css";

/** Page title with an optional subtitle, a short context label and the page's actions on the right. */
export default function PageHeader({ title, subtitle, context, actions }) {
    return (
        <header className="ui-page-header">
            <div className="ui-page-header__text">
                <div className="ui-page-header__line">
                    <h1 className="ui-page-header__title">{title}</h1>
                    {context && <span className="ui-page-header__context">{context}</span>}
                </div>
                {subtitle && <p className="ui-page-header__subtitle">{subtitle}</p>}
            </div>
            {actions && <div className="ui-page-header__actions">{actions}</div>}
        </header>
    );
}
